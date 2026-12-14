# API Gatewayの学習

CDKで API Gateway を構築する。APIは lambdaで実装する。

## セキュリティ

Cognito のユーザープールで認証する。ユーザーは email とパスワードでサインインし、発行された ID トークン(JWT)を `Authorization` ヘッダーに付けて API を呼ぶ。

| パス             | 認証         |
| ---------------- | ------------ |
| `/api/v1/health` | なし(監視用) |
| `/api/v1/hello`  | 必要         |
| `/api/v1/sum`    | 必要         |

- ユーザーは管理者が AWS コンソールで作成する(セルフサインアップは無効)
- 認証が必要な API をトークンなし、または不正・期限切れのトークンで呼ぶと 401 を返す

```json
{
  "status": 401,
  "message": "UNAUTHORIZED"
}
```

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

入力の扱い(チェックは Lambda で行う):

- `a` と `b` は必須。どちらかがないときは 400
- 数値でないとき(文字列、`null`、`true`/`false`、配列、オブジェクト)は 400
- 小数は、足す前にそれぞれ整数に四捨五入する(0.5 は 0 から遠い方へ。例: `2.5` → `3`、`-0.5` → `-1`)
- 絶対値が 10^15 を超えるとき、`NaN`・`Infinity` のときは 400
- 余分な項目は無視する
- body が空、JSON として不正、オブジェクトでないときは 400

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

| パス                       | 内容                                                           |
| -------------------------- | -------------------------------------------------------------- |
| `lib/api_jikken-stack.ts`  | スタック定義(Lambda、API Gateway、Cognito)                     |
| `lambda/<関数名>/index.py` | Lambda のハンドラ(Python 3.14)。関数ごとにディレクトリを分ける |
| `test/api_jikken.test.ts`  | スタックのテスト(生成される CloudFormation テンプレートを検証) |
| `test/lambda/test_*.py`    | Lambda ハンドラの単体テスト(Python 標準の unittest)            |

API Gateway は REST API で、ステージは `prod`。Lambda はプロキシ統合でつなぐ。

## 構築と動作確認

### 前提

- Node.js と npm
- AWS CLI(認証設定済み)
- 対象のアカウントとリージョンで `npx cdk bootstrap` を一度実行しておく

### 手順

```sh
npm install

# 型チェックとテスト(npm test はスタックのテストと Lambda の単体テストの両方を実行する)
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

# 認証なしで呼ぶと 401
curl -i "${URL}api/v1/hello"
# HTTP/2 401
# {"status": 401, "message": "UNAUTHORIZED"}
```

`URL` の末尾は `/` なので、パスは `api/...` から続ける。

hello と sum は、次の「認証付きで API を呼び出す」の手順で ID トークンを取得してから呼ぶ。

存在しないパスやメソッドを呼ぶと、REST API は 404 ではなく `403 {"message":"Missing Authentication Token"}` を返す。

### 認証付きで API を呼び出す

#### 1. ユーザーを作成する(AWS コンソール)

1. Amazon Cognito → ユーザープール → `api-jikken-users` → ユーザー → 「ユーザーを作成」
2. email を入力し、「E メールアドレスを検証済みとしてマーク」にチェックする
3. パスワードを設定する(または招待メールで一時パスワードを送る)

コンソールで作ったユーザーは、パスワードの変更が必要な状態(`FORCE_CHANGE_PASSWORD`)になる。このままではトークンを取得できないので、次の2で確定させる。

#### 2. パスワードを確定させる

スタックの出力から ID を取得しておく。

```sh
out() { aws cloudformation describe-stacks --stack-name ApiJikkenStack \
  --query "Stacks[0].Outputs[?starts_with(OutputKey,'$1')].OutputValue" --output text; }
URL=$(out ApiEndpoint)
USER_POOL_ID=$(out UserPoolId)
CLIENT_ID=$(out UserPoolClientId)
```

管理者がパスワードを確定させる:

```sh
aws cognito-idp admin-set-user-password --user-pool-id "$USER_POOL_ID" \
  --username user@example.com --password '<新しいパスワード>' --permanent
```

(ユーザー自身が初回サインイン時に変更する場合は、サインインで返る `NEW_PASSWORD_REQUIRED` チャレンジに `aws cognito-idp respond-to-auth-challenge` で答える。)

#### 3. サインインして ID トークンを取得する

```sh
read -rs PASSWORD   # パスワードをシェルの履歴に残さないため、入力して Enter
ID_TOKEN=$(aws cognito-idp initiate-auth --client-id "$CLIENT_ID" \
  --auth-flow USER_PASSWORD_AUTH \
  --auth-parameters "USERNAME=user@example.com,PASSWORD=$PASSWORD" \
  --query AuthenticationResult.IdToken --output text)
```

ID トークンの有効期限は1時間(既定)。切れたら取得し直す。

#### 4. トークンを付けて呼ぶ

```sh
curl -i -H "Authorization: $ID_TOKEN" "${URL}api/v1/hello"
# HTTP/2 200
# {"status": 200, "message": "Hello, World!"}

curl -i -X POST -H "Authorization: $ID_TOKEN" -H 'Content-Type: application/json' \
  -d '{"a": 1, "b": 2}' "${URL}api/v1/sum"
# HTTP/2 200
# {"sum": 3}
```

### 削除

```sh
npx cdk destroy
```

ユーザープールもユーザーごと削除される。
    