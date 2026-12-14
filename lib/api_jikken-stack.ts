import * as path from "node:path";
import * as cdk from "aws-cdk-lib/core";
import * as apigateway from "aws-cdk-lib/aws-apigateway";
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

    // リソースツリー: / → /api → /api/v1 → /api/v1/{health,hello,sum}
    const v1 = api.root.addResource("api").addResource("v1");

    // LambdaIntegration は既定で Lambda プロキシ統合(AWS_PROXY)。
    // API Gateway から Lambda を呼ぶ権限(AWS::Lambda::Permission)も自動で追加される。
    v1.addResource("health").addMethod("GET", new apigateway.LambdaIntegration(healthFunction));
    v1.addResource("hello").addMethod("GET", new apigateway.LambdaIntegration(helloFunction));
    // 入力チェックは Lambda 側で行う(lambda/sum/index.py)。
    v1.addResource("sum").addMethod("POST", new apigateway.LambdaIntegration(sumFunction));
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
