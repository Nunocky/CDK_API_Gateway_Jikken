import json


def handler(event, context):
    # API Gateway の Lambda プロキシ統合では、ステータスコード・ヘッダー・ボディ(文字列)を返す。
    status = 200
    return {
        "statusCode": status,
        "headers": {"Content-Type": "application/json"},
        "body": json.dumps({"status": status, "message": "Hello, World!"}),
    }
