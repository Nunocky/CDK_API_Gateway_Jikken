import * as path from "node:path";
import * as cdk from "aws-cdk-lib/core";
import * as apigateway from "aws-cdk-lib/aws-apigateway";
import * as cognito from "aws-cdk-lib/aws-cognito";
import * as lambda from "aws-cdk-lib/aws-lambda";
import { Construct } from "constructs";

export class ApiJikkenStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // Step 1: 各エンドポイント用の Lambda (Python)。
    const healthFunction = this.pythonFunction("HealthFunction", "health");
    const helloFunction = this.pythonFunction("HelloFunction", "hello");
    const sumFunction = this.pythonFunction("SumFunction", "sum");

    // Step 2: REST API。
    // deploy: true で Deployment と Stage が作られ、URL が Output に出る。
    const api = new apigateway.RestApi(this, "Api", {
      restApiName: "api-jikken",
      // 既定値は feature flag 次第で変わる(テストでは cdk.json が読まれない)ので明示する。
      cloudWatchRole: false,
      deploy: true, // 既定値
      deployOptions: { stageName: "prod" }, // 既定値
    });

    // Step 7: Cognito によるユーザー管理と認証。
    // ユーザーは管理者がコンソールで作成し、email とパスワードでサインインする。
    const userPool = new cognito.UserPool(this, "UserPool", {
      userPoolName: "api-jikken-users",
      selfSignUpEnabled: false, // 既定値。ユーザーを作れるのは管理者だけ
      signInAliases: { email: true }, // email でサインインする(作成後は変更できない)
      signInCaseSensitive: false, // email の大文字・小文字を区別しない(作成後は変更できない)
      // 学習用なので、スタック削除時にユーザープールも削除する(既定は RETAIN で残る)。
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // アプリ(今は curl、あとでモバイル/Web)がサインインに使うクライアント。
    // モバイル/ブラウザではシークレットを安全に持てないので、シークレットなし(パブリッククライアント)。
    const userPoolClient = userPool.addClient("AppClient", {
      generateSecret: false, // 既定値
      authFlows: {
        userPassword: true, // USER_PASSWORD_AUTH: CLI で email とパスワードからトークンを取る
        userSrp: true, // USER_SRP_AUTH: パスワードを送らない方式。Amplify などの SDK が使う
      },
    });

    // ID トークン(JWT)を検証するオーソライザー。
    // メソッドに authorizationScopes を指定しない間は ID トークンを受け付ける。
    const authorizer = new apigateway.CognitoUserPoolsAuthorizer(this, "Authorizer", {
      cognitoUserPools: [userPool],
    });
    const requireAuth: apigateway.MethodOptions = {
      authorizer,
      authorizationType: apigateway.AuthorizationType.COGNITO,
    };

    // 認証に失敗したとき(トークンなし、不正、期限切れ)のレスポンスを他の API と同じ形にする。
    // Gateway Response は API Gateway が Lambda を呼ばずに返すエラー。
    api.addGatewayResponse("Unauthorized", {
      type: apigateway.ResponseType.UNAUTHORIZED,
      statusCode: "401",
      templates: {
        "application/json": '{"status": 401, "message": "UNAUTHORIZED"}',
      },
    });

    // リソースツリー: / → /api → /api/v1 → /api/v1/{health,hello,sum}
    const v1 = api.root.addResource("api").addResource("v1");

    // LambdaIntegration は既定で Lambda プロキシ統合(AWS_PROXY)。
    // API Gateway から Lambda を呼ぶ権限(AWS::Lambda::Permission)も自動で追加される。
    // health は監視用なので認証なし。
    v1.addResource("health").addMethod("GET", new apigateway.LambdaIntegration(healthFunction));
    v1.addResource("hello").addMethod("GET", new apigateway.LambdaIntegration(helloFunction), requireAuth);
    // 入力チェックは Lambda 側で行う(lambda/sum/index.py)。
    v1.addResource("sum").addMethod("POST", new apigateway.LambdaIntegration(sumFunction), requireAuth);

    // サインインに必要な ID を出力する(デプロイ時に表示される)。
    new cdk.CfnOutput(this, "UserPoolId", { value: userPool.userPoolId });
    new cdk.CfnOutput(this, "UserPoolClientId", { value: userPoolClient.userPoolClientId });
  }

  // lambda/<dir>/index.py の handler を実行する Python の Lambda を作る。
  // Code.fromAsset はディレクトリをそのまま zip にしてアセットにする(ビルド処理なし)。
  // 関数ごとにディレクトリを分けると、変更した関数のアセットだけが更新される。
  // id は CloudFormation の論理 ID の元になるので、変えるとリソースが作り直される。
  private pythonFunction(id: string, dir: string): lambda.Function {
    return new lambda.Function(this, id, {
      runtime: lambda.Runtime.PYTHON_3_14,
      handler: "index.handler", // <ファイル名>.<関数名>
      code: lambda.Code.fromAsset(path.join(__dirname, "../lambda", dir), {
        exclude: ["__pycache__"],
      }),
    });
  }
}
