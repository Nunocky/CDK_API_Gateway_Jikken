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

function authorizerId(): string {
  const ids = Object.keys(template.findResources('AWS::ApiGateway::Authorizer'));
  expect(ids).toHaveLength(1);
  return ids[0];
}

test('Python の Lambda 関数が3つ作られる', () => {
  template.resourceCountIs('AWS::Lambda::Function', 3);
  template.allResourcesProperties('AWS::Lambda::Function', {
    Handler: 'index.handler',
    Runtime: 'python3.14',
  });
});

test('REST API に /api/v1/{health,hello,sum} のリソースツリーがある', () => {
  template.resourceCountIs('AWS::ApiGateway::RestApi', 1);
  template.resourceCountIs('AWS::ApiGateway::Resource', 5);
  const v1 = resourceIdOf('v1');
  for (const pathPart of ['health', 'hello', 'sum']) {
    template.hasResourceProperties('AWS::ApiGateway::Resource', {
      PathPart: pathPart,
      ParentId: { Ref: v1 },
    });
  }
});

test.each([
  ['GET', 'health', 'NONE', 'HealthFunction'],
  ['GET', 'hello', 'COGNITO_USER_POOLS', 'HelloFunction'],
  ['POST', 'sum', 'COGNITO_USER_POOLS', 'SumFunction'],
])('%s /api/v1/%s は認証 %s で %s へのプロキシ統合', (httpMethod, pathPart, authorizationType, functionId) => {
  const methods = template.findResources('AWS::ApiGateway::Method', {
    Properties: {
      HttpMethod: httpMethod,
      ResourceId: { Ref: resourceIdOf(pathPart) },
      AuthorizationType: authorizationType,
      AuthorizerId: authorizationType === 'NONE' ? Match.absent() : { Ref: authorizerId() },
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

test('ユーザープールは email でサインインし、管理者だけがユーザーを作れる', () => {
  template.resourceCountIs('AWS::Cognito::UserPool', 1);
  template.hasResourceProperties('AWS::Cognito::UserPool', {
    UsernameAttributes: ['email'],
    AdminCreateUserConfig: { AllowAdminCreateUserOnly: true },
    UsernameConfiguration: { CaseSensitive: false },
  });
});

test('スタック削除時にユーザープールも削除される', () => {
  template.hasResource('AWS::Cognito::UserPool', {
    DeletionPolicy: 'Delete',
    UpdateReplacePolicy: 'Delete',
  });
});

test('アプリクライアントはシークレットなしで、パスワード認証と SRP を使える', () => {
  template.hasResourceProperties('AWS::Cognito::UserPoolClient', {
    GenerateSecret: false,
    ExplicitAuthFlows: Match.arrayWith(['ALLOW_USER_PASSWORD_AUTH', 'ALLOW_USER_SRP_AUTH']),
  });
});

test('オーソライザーはこのユーザープールの JWT を Authorization ヘッダーから検証する', () => {
  template.hasResourceProperties('AWS::ApiGateway::Authorizer', {
    Type: 'COGNITO_USER_POOLS',
    IdentitySource: 'method.request.header.Authorization',
    ProviderARNs: [{ 'Fn::GetAtt': [Match.stringLikeRegexp('^UserPool'), 'Arn'] }],
  });
});

test('認証エラーは {"status":401,"message":"UNAUTHORIZED"} を返す', () => {
  template.hasResourceProperties('AWS::ApiGateway::GatewayResponse', {
    ResponseType: 'UNAUTHORIZED',
    StatusCode: '401',
    ResponseTemplates: {
      'application/json': '{"status": 401, "message": "UNAUTHORIZED"}',
    },
  });
});
