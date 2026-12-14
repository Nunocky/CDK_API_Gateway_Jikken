# API Gatewayの学習

CDKで API Gateway を構築する。APIは lambdaで実装する。

## セキュリティ

初期バージョンは OPEN。あとで Cognitoを使ったOIDC認証を追加する。

## API

### /api/v1/health

GETメソッド。JSON形式でステータスとメッセージを返す。

レスポンス例
```json
{
  "status": 200,
  "message": "OK"
}
```

### /api/v1/hello

GETメソッド。JSON形式でステータスとメッセージを返す。

レスポンス例
```json
{
  "status": 200,
  "message": "Hello, World!"
}
```

### /api/v1/sum

POSTメソッド。2つの数を受け取り、その合計を JSON形式で返す。引数の数が足りないときはエラー(400)を返す。

リクエスト例
```json
{
  "a": 1,
  "b": 2
}
```

レスポンス例
```json
{
  "sum": 3
}
```

エラー例

```json
{
  "status": 400,
  "message": "INVALID ARGUMENT"
}
```

## 構成

| パス | 内容 |
| --- | --- |
| `lib/api_jikken-stack.ts` | スタック定義(Lambda と API Gateway) |
| `lambda/<関数名>/index.py` | Lambda のハンドラ(Python 3.14)。関数ごとにディレクトリを分ける |
| `test/api_jikken.test.ts` | スタックのテスト(生成される CloudFormation テンプレートを検証) |

API Gateway は REST API で、ステージは `prod`。Lambda はプロキシ統合でつなぐ。

## 構築と動作確認

### 前提

- Node.js と npm
- AWS CLI(認証設定済み)
- 対象のアカウントとリージョンで `npx cdk bootstrap` を一度実行しておく

### 手順

```sh
npm install

# 型チェックとテスト
npm run build
npm test

# テンプレートの生成と、デプロイ済みスタックとの差分確認
npx cdk synth
npx cdk diff

# デプロイ(AWS アカウントにリソースが作られる)
npx cdk deploy
```

### API の URL を取得する

デプロイ時に `ApiJikkenStack.ApiEndpoint...` として表示される。あとから取得するときは AWS CLI を使う。

CloudFormation の出力から取得する:

```sh
aws cloudformation describe-stacks --stack-name ApiJikkenStack \
  --query "Stacks[0].Outputs[?starts_with(OutputKey,'ApiEndpoint')].OutputValue" --output text
```

API Gateway の API ID から組み立てる(REST API には URL を返す API がない):

```sh
API_ID=$(aws apigateway get-rest-apis --query "items[?name=='api-jikken'].id" --output text)
echo "https://${API_ID}.execute-api.<リージョン>.amazonaws.com/prod/"
```

### API を呼び出す

```sh
URL=$(aws cloudformation describe-stacks --stack-name ApiJikkenStack \
  --query "Stacks[0].Outputs[?starts_with(OutputKey,'ApiEndpoint')].OutputValue" --output text)

curl -i "${URL}api/v1/health"
# HTTP/2 200
# content-type: application/json
# {"status": 200, "message": "OK"}
```

`URL` の末尾は `/` なので、パスは `api/...` から続ける。

存在しないパスやメソッドを呼ぶと、REST API は 404 ではなく `403 {"message":"Missing Authentication Token"}` を返す。

### 削除

```sh
npx cdk destroy
```
