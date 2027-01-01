# Heimdal AWS Backend & Agent Toolkit (`eu-north-1`)

This folder wires every server-side feature of Heimdal (Express API, AI provider proxies, MCP/A2A, account deletion, email unsubscribe, Gemini Live Voice WebSocket, and Heimdal Pilot / Remote Desktop WebSocket relay) for **AWS in your selected Region: `eu-north-1`**.

## Why ECS Fargate + ALB?
- **AWS App Runner is unavailable in `eu-north-1`** under the new AWS experience.
- Heimdal uses persistent bidirectional WebSockets (`/api/agent/live` and `/api/pilot/ws`) and SSE streaming, which Lambda does not natively keep open.
- **ECS Fargate + Application Load Balancer** supports HTTP, SSE, and long-lived WebSockets (`idle_timeout = 3600s`), keeps zero secrets in git (**Secrets Manager**), logs to **CloudWatch Logs** (`eu-north-1`, 30-day retention), and skips NAT Gateways to keep monthly cost down.
- Zero cross-Region resources, zero Lambda@Edge, zero StackSets.

## Cost & Plan Note
- Check your project plan first with `aws freetier get-account-plan-state --profile heimdal`.
- An always-on Fargate task (`0.25 vCPU / 512 MB`) + ALB typically runs ~$25–$35/month in `eu-north-1` after free credits. You can set `DesiredCount=0` when paused, and always configure a spend limit in **AWS Settings → Billing**.

## 1. Set Up Agent Toolkit for AWS (on your local computer)
Run once on macOS/Linux (requires a browser for `aws login`; credentials last 12 hours and renew for 90 days):

```bash
chmod +x infra/aws/setup-agent-toolkit.sh infra/aws/deploy-eu-north-1.sh
./infra/aws/setup-agent-toolkit.sh heimdal
```

After setup, add `"env": { "AWS_MCP_PROXY_PROFILES": "heimdal" }` to the `aws-mcp` entry in each AI tool MCP config file.

## 2. Deploy the Backend to `eu-north-1`

**Option A — From your computer:**
```bash
ALLOWED_ORIGIN="https://trippleaisysytems.github.io" ./infra/aws/deploy-eu-north-1.sh
```

**Option B — From GitHub Actions (zero long-lived keys):**
1. In the **AWS Management Console** (`eu-north-1`) → **CloudFormation** → **Create stack**, upload `infra/aws/github-oidc-role.yaml` and create the stack (check `CAPABILITY_NAMED_IAM`).
2. Copy the `GitHubDeployRoleArn` output into GitHub repo **Settings → Secrets and variables → Actions → New repository secret** named **`AWS_DEPLOY_ROLE_ARN`**.
3. Open **GitHub Actions → Deploy Heimdal Backend (AWS eu-north-1) → Run workflow**.

> Note: Deployed services show up inside the **AWS Management Console** (CloudFormation, ECS, ECR, Secrets Manager in `eu-north-1`), not on the `settings.aws.com/projects` overview page.

Note the `ApiBaseUrl` and `SecretArn` printed at the end.

## 3. Add Server Secrets in AWS Secrets Manager
Open **AWS Secrets Manager** in `eu-north-1` → select **`heimdal/prod/env`** → replace `{}` with a JSON object containing only the keys you want active (Heimdal hydrates them automatically via `HEIMDAL_ENV_JSON` at startup):

```json
{
  "ALLOWED_ORIGIN": "https://trippleaisysytems.github.io",
  "GEMINI_API_KEY": "...",
  "SUPABASE_URL": "...",
  "SUPABASE_SERVICE_ROLE_KEY": "...",
  "SENTRY_DSN": "...",
  "RESEND_API_KEY": "...",
  "EMAIL_FROM": "...",
  "N8N_WEBHOOK_SECRET": "..."
}
```

> **Supabase key check:** Use the **`service_role` / `sb_secret_...`** key for `SUPABASE_SERVICE_ROLE_KEY` here in AWS Secrets Manager **only**. Use the **`anon` / `sb_publishable_...`** key for `VITE_SUPABASE_ANON_KEY` in GitHub Pages / Android builds. Never put `service_role` in a `VITE_` variable; if you ever did, rotate it in Supabase **Project Settings → API** immediately.

Then force a zero-downtime task restart:
```bash
aws ecs update-service --profile heimdal --region eu-north-1 \
  --cluster heimdal-cluster --service heimdal-service --force-new-deployment
```

## 4. Enable HTTPS & Wire Frontends
1. Request a free **AWS ACM certificate** in `eu-north-1` for your API domain (e.g. `api.yourdomain.com`), point DNS to `AlbDnsName`, and re-run deploy with `CERT_ARN="arn:aws:acm:eu-north-1:..."`.
2. Set **`VITE_AGENT_API_BASE`** to your HTTPS API URL in GitHub repository Variables/Secrets (used by both GitHub Pages and Android APK builds).
3. All AI chat, voice, pairing QR relay, Remote Desktop streaming, email unsubscribe, and account-deletion endpoints will route automatically to AWS `eu-north-1`.
