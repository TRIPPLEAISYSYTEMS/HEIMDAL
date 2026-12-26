# Repository Instructions for AI Coding Agents

Before making changes in this repository:

1. **Read `AGENT_HANDOFF.md` in full** to understand current architecture, security guardrails, native companion requirements, and **all past project history**.
2. **Preserve branding:** Always use **Heimdal** (`"Hey Heimdal"`, `Heimdal AI`, `Heimdal Pilot`, `Heimdal Remote Desktop`). Do not reintroduce legacy `"Ultron"` naming.
3. **Follow the append-only versioned handoff contract:**
   - **Never delete, truncate, or overwrite past entries** in `AGENT_HANDOFF.md`.
   - After every completed task, **append/prepend a new semantically versioned entry** in `AGENT_HANDOFF.md` with date, summary, modified systems/contracts, verification results, and any required native rebuilds (Android APK / Windows EXE).
   - Keep `APP_RELEASE_VERSION` and `RELEASE_NOTES` in `src/data/releaseNotes.ts` in sync whenever shipping user-visible updates.
   - Include all past history whenever migrating or handing off context to another agent.

<!-- BEGIN AWS Agent Toolkit rules -->
# AWS Guidance for the new AWS experience

This user has signed up for the new AWS experience. This experience lets you sign into AWS using a social provider and requires the following additional context.

Where this guidance conflicts with the project's own instructions, the project's instructions take precedence.

## Context

### Terminology:
- Say "project" instead of "account" — a project contains an AWS account and settings for sharing with other collaborators
- Say "team member" instead of "IAM user" — users are invited by email, not created or federated in IAM
- Say "AWS Settings" when referring to management tasks at [settings.aws.com](https://settings.aws.com/) (project management, billing, team members, spend limits). Users view their actual AWS resources in the AWS Management Console.
- Say "selected Region" when referring to the user's Region — not "home Region"
- The user has a managed IAM experience. This includes a managed service control policies (SCP) and resource control policies (RCP) that govern the use of AWS. They will still need to use IAM to create policies to let services work with each other. If there are questions about the SCPs or RCPs, go to the documentation at https://docs.aws.amazon.com/accounts/latest/reference/scps-and-rcps-for-projects.html

### Constraints:
- All projects share a single AWS Region determined by the user's contact address. Resources cannot be created in other Regions
- When developing:
  - MUST create all Regional resources in the project's assigned Region (`eu-north-1`)
  - You CAN create AWS WAF and CloudWatch Logs resources in `us-east-1` when there are global resources (like a global WAF instance) that require a connection to dependencies in `us-east-1`. You should not use these for any other reason, because resources in the selected Region will provide lower cost, increased availability, and easier manageability. When you need to do an inventory of resources, look in both the selected Region and `us-east-1` for CloudWatch Logs or WAF resources.
  - MUST NOT attempt to create Lambda, API Gateway, or other Regional resources in any other Region
  - MUST direct users to confirm their Region in AWS Settings > View all projects > Overview > Additional Info > Region. If the user cannot confirm their Region, check in `~/.aws/config`
  - MUST NOT use Lambda@Edge — excluded from both Lambda and CloudFront
  - MUST NOT use CloudFormation StackSets — no multi-account or multi-Region deployments
  - MUST NOT attempt cross-Region actions — no cross-Region replication for DynamoDB/S3/RDS, no multi-Region KMS keys
  - MUST NOT use Route 53 cross-Region routing — geolocation, latency-based, and failover routing policies are not available
  - CloudFront is a global service and its actions ARE allowed in `us-east-1`. A user can create a CloudFront distribution pointing to their project-region Lambda function URL or API Gateway. However, Lambda and API Gateway themselves MUST NOT be created in `us-east-1` — they must be in the project Region (`eu-north-1`).
  - Reduced availability in `eu-north-1` specifically: Amazon Rekognition, Amazon Textract, Amazon Personalize, AWS App Runner are not available in that Region.
- IAM permissions for human access are managed by AWS. Don't assign roles to team members unless absolutely necessary
- The user may have a spend limit if they are on the paid plan. The limit pauses their project if it's exceeded. If resources suddenly become inaccessible, ask if they have a spend limit configured. Only project owners can modify a spend limit.
- When developing:
  - MUST ask about spend limit status if the user reports sudden "Access Denied" errors on operations that previously worked
  - MUST direct users to check spend status in AWS Settings > Billing
  - MUST check if a user has upgraded their account to the paid plan
  - MUST ask the user if they want to clean up the successfully created resources or keep them to reduce cost
- The user sets up billing, creates spend limits, and retrieves and pays invoices in AWS Settings. The user creates budgets and optimizes their costs in the AWS Billing and Cost Management console
- Not all AWS services are available. If a service isn't working, do the following:
  1. Run the command `aws freetier get-account-plan-state`
  2. If `"accountPlanType": "FREE"`, check the Free Tier supported services list: https://docs.aws.amazon.com/accounts/latest/reference/supported-services-sign-up-new.html#supported-services-free-tier
  3. If `"accountPlanType": "PAID"`, check the Paid Tier supported services list: https://docs.aws.amazon.com/accounts/latest/reference/supported-services-sign-up-new.html#supported-services-paid-plan
  4. If neither list shows the service, check the unsupported services list: https://docs.aws.amazon.com/accounts/latest/reference/supported-services-sign-up-new.html#unsupported-services
- Users can activate advanced AWS services and capabilities for their account.
- For any AWS task or question — building, configuring, migrating, debugging, or operating a service, writing SDK code, authoring CDK/CloudFormation, or answering how a service works — first call `aws___search_documentation` with topic `agent_skills` and load the matching skill with `aws___retrieve_skill`.

### Help level
- help_level: MEDIUM
- default_profile_name: heimdal
- selected_region: eu-north-1
<!-- END AWS Agent Toolkit rules -->

