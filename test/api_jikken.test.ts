import * as cdk from 'aws-cdk-lib/core';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { ApiJikkenStack } from '../lib/api_jikken-stack';

let template: Template;

beforeAll(() => {
  const app = new cdk.App();
  const stack = new ApiJikkenStack(app, 'TestStack');
  template = Template.fromStack(stack);
});

// PathPart からリソースの論理 ID を探す。
function resourceIdOf(pathPart: string): string {
  const ids = Object.keys(
    template.findResources('AWS::ApiGateway::Resource', {
      Properties: { PathPart: pathPart },
    }),
  );
  expect(ids).toHaveLength(1);
  return ids[0];
}

test('Python の Lambda 関数が2つ作られる', () => {
  template.resourceCountIs('AWS::Lambda::Function', 2);
  template.allResourcesProperties('AWS::Lambda::Function', {
    Handler: 'index.handler',
    Runtime: 'python3.14',
  });
});

test('REST API に /api/v1/health と /api/v1/hello のリソースツリーがある', () => {
  template.resourceCountIs('AWS::ApiGateway::RestApi', 1);
  template.resourceCountIs('AWS::ApiGateway::Resource', 4);
  const v1 = resourceIdOf('v1');
  for (const pathPart of ['health', 'hello']) {
    template.hasResourceProperties('AWS::ApiGateway::Resource', {
      PathPart: pathPart,
      ParentId: { Ref: v1 },
    });
  }
});

test.each([
  ['health', 'HealthFunction'],
  ['hello', 'HelloFunction'],
])('GET /api/v1/%s は認証なしで %s へのプロキシ統合', (pathPart, functionId) => {
  const methods = template.findResources('AWS::ApiGateway::Method', {
    Properties: {
      HttpMethod: 'GET',
      ResourceId: { Ref: resourceIdOf(pathPart) },
      AuthorizationType: 'NONE',
      Integration: {
        Type: 'AWS_PROXY',
        IntegrationHttpMethod: 'POST', // Lambda の呼び出しは常に POST
      },
    },
  });
  expect(Object.keys(methods)).toHaveLength(1);
  // 統合先の URI が正しい関数を参照している(論理 ID は "<id><ハッシュ>")。
  const uri = JSON.stringify(Object.values(methods)[0].Properties.Integration.Uri);
  expect(uri).toMatch(new RegExp(`"${functionId}[0-9A-F]{8}"`));
});

test('API Gateway から Lambda を呼ぶ権限が付く', () => {
  template.hasResourceProperties('AWS::Lambda::Permission', {
    Action: 'lambda:InvokeFunction',
    Principal: 'apigateway.amazonaws.com',
    SourceArn: Match.anyValue(),
  });
});

test('CloudWatch 用のアカウント設定は作らない', () => {
  template.resourceCountIs('AWS::ApiGateway::Account', 0);
});
