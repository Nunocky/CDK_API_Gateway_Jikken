# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Also follow [AGENTS.md](AGENTS.md): before writing constructs for an AWS service, read that service's README in `node_modules/aws-cdk-lib/<module>/README.md`, section by section (list headings with `grep -n '^#'`, then read only the sections you need with `sed -n`).

## Project goal

A learning project ("API Gateway の学習"): build an API Gateway REST API with AWS CDK (TypeScript), with each endpoint implemented as a Lambda function. The spec lives in [README.md](README.md) (Japanese):

| Path | Method | Behavior |
| --- | --- | --- |
| `/api/v1/health` | GET | `{"status":200,"message":"OK"}` |
| `/api/v1/hello` | GET | `{"status":200,"message":"Hello, World!"}` |
| `/api/v1/sum` | POST | body `{"a":1,"b":2}` → `{"sum":3}`; missing arguments → 400 `{"status":400,"message":"INVALID ARGUMENT"}` |

Security: a Cognito user pool (email + password, users created by an admin in the console) issues JWTs, and a `CognitoUserPoolsAuthorizer` checks the ID token on `hello` and `sum`; `health` stays open for monitoring. Auth failures return 401 `{"status":401,"message":"UNAUTHORIZED"}` through a Gateway Response. Mobile and web apps (OAuth with access tokens and scopes) come later.

Current state: the stack in `lib/api_jikken-stack.ts` and the test in `test/api_jikken.test.ts` are still the empty `cdk init` scaffold. No Lambda handler code exists yet.

## Commands

- `npm run build`: type-check only (`tsc` with `noEmit: true`; it writes no JS).
- `npm run test`: Jest tests in `test/**/*.test.ts`.
- Run one test file: `npx jest test/api_jikken.test.ts`. Run one test by name: `npx jest -t '<test name>'`.
- `npx cdk synth` / `npx cdk diff`: synthesize the template, or compare it with the deployed stack.
- `npx cdk deploy` changes a real AWS account. Ask the user first.

## Toolchain notes

- The CDK app runs as `npx tsc && npx tsx bin/api_jikken.ts` (see `cdk.json`), so a type error blocks `synth`, `diff` and `deploy`.
- Jest compiles with `@swc/jest`, which does no type-checking. Passing tests do not mean the code type-checks; run `npm run build` too.
- `aws-cdk-lib/testhelpers/jest-autoclean` is a Jest setup file. Write stack tests with `Template.fromStack` from `aws-cdk-lib/assertions`.
- The `core` module is imported as `aws-cdk-lib/core`, not `aws-cdk-lib`.
- TypeScript is ~7.0, the module mode is `NodeNext`, and `isolatedModules` is on.
- The stack is environment-agnostic: no `env` is set in `bin/api_jikken.ts`, so account/region lookups won't work unless you add one.
