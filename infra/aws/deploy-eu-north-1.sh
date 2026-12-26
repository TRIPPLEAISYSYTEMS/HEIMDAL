#!/usr/bin/env bash
set -euo pipefail

# Build, push, and deploy Heimdal backend to AWS ECS Fargate in eu-north-1
PROFILE="${AWS_PROFILE:-heimdal}"
REGION="eu-north-1"
STACK_NAME="${STACK_NAME:-heimdal-backend}"
PROJECT_NAME="${PROJECT_NAME:-heimdal}"
ALLOWED_ORIGIN="${ALLOWED_ORIGIN:-https://trippleaisysytems.github.io}"
CERT_ARN="${CERT_ARN:-}"
IMAGE_TAG="${IMAGE_TAG:-$(date +%Y%m%d%H%M%S)}"

echo "==> Verifying AWS credentials for profile '$PROFILE' in '$REGION'..."
ACCOUNT_ID="$(aws sts get-caller-identity --profile "$PROFILE" --query Account --output text)"
ECR_REPO="${ACCOUNT_ID}.dkr.ecr.${REGION}.amazonaws.com/${PROJECT_NAME}-backend"

echo "==> Ensuring CloudFormation stack '$STACK_NAME' exists (initial ECR + VPC + Secret)..."
aws cloudformation deploy \
  --profile "$PROFILE" \
  --region "$REGION" \
  --stack-name "$STACK_NAME" \
  --template-file infra/aws/heimdal-backend.yaml \
  --capabilities CAPABILITY_NAMED_IAM \
  --no-fail-on-empty-changeset \
  --parameter-overrides \
    ProjectName="$PROJECT_NAME" \
    ImageTag="$IMAGE_TAG" \
    AllowedOrigin="$ALLOWED_ORIGIN" \
    CertificateArn="$CERT_ARN" \
    DesiredCount=0

echo "==> Logging in to ECR ($REGION)..."
aws ecr get-login-password --profile "$PROFILE" --region "$REGION" \
  | docker login --username AWS --password-stdin "${ACCOUNT_ID}.dkr.ecr.${REGION}.amazonaws.com"

echo "==> Building Docker image (${ECR_REPO}:${IMAGE_TAG})..."
docker build --platform linux/amd64 -t "${ECR_REPO}:${IMAGE_TAG}" -t "${ECR_REPO}:latest" .

echo "==> Pushing Docker image to ECR..."
docker push "${ECR_REPO}:${IMAGE_TAG}"
docker push "${ECR_REPO}:latest"

echo "==> Updating ECS service with DesiredCount=1..."
aws cloudformation deploy \
  --profile "$PROFILE" \
  --region "$REGION" \
  --stack-name "$STACK_NAME" \
  --template-file infra/aws/heimdal-backend.yaml \
  --capabilities CAPABILITY_NAMED_IAM \
  --no-fail-on-empty-changeset \
  --parameter-overrides \
    ProjectName="$PROJECT_NAME" \
    ImageTag="$IMAGE_TAG" \
    AllowedOrigin="$ALLOWED_ORIGIN" \
    CertificateArn="$CERT_ARN" \
    DesiredCount=1

echo "==> Stack outputs:"
aws cloudformation describe-stacks \
  --profile "$PROFILE" \
  --region "$REGION" \
  --stack-name "$STACK_NAME" \
  --query 'Stacks[0].Outputs[*].[OutputKey,OutputValue]' \
  --output table
