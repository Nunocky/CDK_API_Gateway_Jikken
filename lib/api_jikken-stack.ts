import * as path from "node:path";
import * as cdk from "aws-cdk-lib/core";
import * as apigateway from "aws-cdk-lib/aws-apigateway";
import * as lambda from "aws-cdk-lib/aws-lambda";
import { Construct } from "constructs";

export class ApiJikkenStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // Step 1: /api/v1/health 用の Lambda (Python)。
    // Code.fromAsset はディレクトリをそのまま zip にしてアセットにする(ビルド処理なし)。
    // 関数ごとにディレクトリを分けると、変更した関数のアセットだけが更新される。
    const healthFunction = new lambda.Function(this, "HealthFunction", {
      runtime: lambda.Runtime.PYTHON_3_14,
      handler: "index.handler", // <ファイル名>.<関数名>
      code: lambda.Code.fromAsset(path.join(__dirname, "../lambda/health"), {
        exclude: ["__pycache__"],
      }),
    });

    // Step 2: REST API。
    // 既定で Deployment と "prod" ステージが作られ、URL が Output に出る。
    const api = new apigateway.RestApi(this, "Api", {
      restApiName: "api-jikken",
      // 既定値は feature flag 次第で変わる(テストでは cdk.json が読まれない)ので明示する。
      cloudWatchRole: false,
      deploy: true, // 既定値
      deployOptions: { stageName: "prod" }, // 既定値
    });

    // リソースツリー: / → /api → /api/v1 → /api/v1/health
    const v1 = api.root.addResource("api").addResource("v1");
    const health = v1.addResource("health");

    // LambdaIntegration は既定で Lambda プロキシ統合(AWS_PROXY)。
    // API Gateway から Lambda を呼ぶ権限(AWS::Lambda::Permission)も自動で追加される。
    health.addMethod("GET", new apigateway.LambdaIntegration(healthFunction));
  }
}
