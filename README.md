# API Gatewayの学習

CDKで API Gateway を構築する。APIは lambdaで実装する。

## セキュリティ

初期バージョンは OPEN。あとで Cognitoを使ったOIDC認証を追加する。

## API

### /api/v1/health

GETメソッド。JSON形式で"OK"を返す。

### /api/v1/hello

GETメソッド。JSON形式で"Hello, World!"を返す。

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
  "code": 400,
  "error": "INVALID ARGUMENT"
}
```