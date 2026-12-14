import * as cdk from 'aws-cdk-lib/core';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { ApiJikkenStack } from '../lib/api_jikken-stack';

let template: Template;

beforeAll(() => {
  const app = new cdk.App();
  const stack = new ApiJikkenStack(app, 'TestStack');
  template = Template.fromStack(stack);
});

test('health 用の Lambda 関数が作られる', () => {
  template.resourceCountIs('AWS::Lambda::Function', 1);
  template.hasResourceProperties('AWS::Lambda::Function', {
    Handler: 'index.handler',
    Runtime: 'python3.14',
  });
});

test('REST API に /api/v1/health のリソースツリーがある', () => {
  template.resourceCountIs('AWS::ApiGateway::RestApi', 1);
  for (const pathPart of ['api', 'v1', 'health']) {
    template.hasResourceProperties('AWS::ApiGateway::Resource', {
      PathPart: pathPart,
    });
  }
});

test('GET /api/v1/health は認証なしで Lambda プロキシ統合', () => {
  template.hasResourceProperties('AWS::ApiGateway::Method', {
    HttpMethod: 'GET',
    AuthorizationType: 'NONE',
    Integration: {
      Type: 'AWS_PROXY',
      IntegrationHttpMethod: 'POST', // Lambda の呼び出しは常に POST
    },
  });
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
