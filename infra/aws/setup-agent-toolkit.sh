#!/usr/bin/env bash
set -euo pipefail

# Official Agent Toolkit for AWS setup helper (new AWS experience)
# Selected Region: eu-north-1 | Profile: heimdal
PROFILE="${1:-heimdal}"
PROJECT_REGION="eu-north-1"
TOOLKIT_REGION="us-east-1"

echo "==> Step 1: Checking uv and AWS CLI v2..."
if ! command -v uv >/dev/null 2>&1; then
  echo "Installing uv..."
  curl -LsSf https://astral.sh/uv/install.sh | sh
  export PATH="$HOME/.local/bin:$PATH"
fi

if ! command -v aws >/dev/null 2>&1; then
  echo "Installing AWS CLI v2..."
  curl -fsSL 'https://awscli.amazonaws.com/v2/install.sh' | bash
  export PATH="$HOME/.local/bin:$PATH"
fi

aws --version

echo "==> Step 2: Configuring profile '$PROFILE' for selected Region '$PROJECT_REGION'..."
aws configure set region "$PROJECT_REGION" --profile "$PROFILE"

echo "==> Step 3: Signing in via browser (credentials last 12h, renewable for 90 days)..."
aws login --region "$PROJECT_REGION" --profile "$PROFILE"

echo "==> Step 4: Verifying access..."
aws sts get-caller-identity --profile "$PROFILE"

echo "==> Step 5: Installing Agent Toolkit for AWS (uses $TOOLKIT_REGION service endpoint)..."
aws configure agent-toolkit --yes --region "$TOOLKIT_REGION" --profile "$PROFILE"

echo "==> Step 6: Verifying Agent Toolkit skills catalog..."
aws agent-toolkit list-available-skills --region "$TOOLKIT_REGION" --profile "$PROFILE"

cat <<EOF

Agent Toolkit setup finished!

IMPORTANT — For each AI tool MCP config file that defines "aws-mcp", add:
  "env": {
    "AWS_MCP_PROXY_PROFILES": "$PROFILE"
  }
Keep the generated command, args, timeout, and transport values unchanged.

To use another AWS project later, run: aws login --profile <name>
add that profile name to space-separated AWS_MCP_PROXY_PROFILES, and restart your AI tool.
EOF
