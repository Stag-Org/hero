#!/usr/bin/env bash
#
# One-time AWS setup for the DA Server workflow (.github/workflows/double-agent-server.yml), which starts and
# stops the DoubleAgent server's EC2 instance from GitHub Actions. Run it once with an AWS login that can
# manage IAM, for example on your own machine:
#
#   double-agent/server/aws-github-role.sh
#
# It finds the instance by its Name tag, then creates (or updates, so it is safe to run again):
#   - the IAM OIDC identity provider for GitHub Actions, if the account doesn't have it yet
#   - an IAM role that only runs of this repository's main branch can assume, with one inline policy:
#     start and stop that one instance, and describe instances (EC2 can't limit Describe to one instance)
# Then it stores the role ARN and instance id as repository secrets and the region as a variable with the
# GitHub CLI, or prints them for you to add under Settings -> Secrets and variables -> Actions.
#
# Settings (environment variables):
#   AWS_REGION    region of the instance (default: the AWS CLI's configured region, else us-west-2)
#   DA_NAME_TAG   the instance's Name tag (default hero-double-agent)
#   DA_INSTANCE   the instance id, instead of looking it up by tag
#   ROLE_NAME     the IAM role to create (default github-hero-double-agent-server)
#   REPO          the GitHub repository allowed to use the role (default Stag-Org/hero)
#   BRANCH        the branch whose runs may use it (default main)
#   AWS_PROFILE   as usual for the AWS CLI
#
# Undo: aws iam delete-role-policy --role-name <ROLE_NAME> --policy-name start-stop-instance
#       aws iam delete-role --role-name <ROLE_NAME>
#   (leave the OIDC provider if anything else in the account uses it)

set -euo pipefail

REGION="${AWS_REGION:-$(aws configure get region 2>/dev/null || true)}"
REGION="${REGION:-us-west-2}"
DA_NAME_TAG="${DA_NAME_TAG:-hero-double-agent}"
ROLE_NAME="${ROLE_NAME:-github-hero-double-agent-server}"
REPO="${REPO:-Stag-Org/hero}"
BRANCH="${BRANCH:-main}"
OIDC_HOST="token.actions.githubusercontent.com"

command -v aws > /dev/null || { echo "The AWS CLI (v2) is needed: https://aws.amazon.com/cli/" >&2; exit 1; }

ACCOUNT="$(aws sts get-caller-identity --query Account --output text)"
echo "AWS account $ACCOUNT, region $REGION"

if [ -n "${DA_INSTANCE:-}" ]; then
  INSTANCE_ID="$DA_INSTANCE"
else
  INSTANCE_ID="$(aws ec2 describe-instances --region "$REGION" \
    --filters "Name=tag:Name,Values=$DA_NAME_TAG" \
    "Name=instance-state-name,Values=pending,running,stopping,stopped" \
    --query 'Reservations[].Instances[].InstanceId' --output text)"
  case "$INSTANCE_ID" in
    "" | None)
      echo "No instance tagged Name=$DA_NAME_TAG in $REGION. Set DA_INSTANCE or DA_NAME_TAG." >&2
      exit 1
      ;;
    *[[:space:]]*)
      echo "More than one instance is tagged Name=$DA_NAME_TAG ($INSTANCE_ID). Set DA_INSTANCE to the right one." >&2
      exit 1
      ;;
  esac
fi
echo "Instance $INSTANCE_ID"

# 1. GitHub's OIDC identity provider (one per account)
PROVIDER_ARN="arn:aws:iam::$ACCOUNT:oidc-provider/$OIDC_HOST"
if aws iam get-open-id-connect-provider --open-id-connect-provider-arn "$PROVIDER_ARN" > /dev/null 2>&1; then
  echo "OIDC provider for GitHub Actions already exists"
else
  # IAM trusts GitHub's certificate through its own CA library, so the thumbprint isn't used, but older CLIs
  # still require one
  aws iam create-open-id-connect-provider --url "https://$OIDC_HOST" --client-id-list sts.amazonaws.com \
    --thumbprint-list 6938fd4d98bab03faadb97b34396831e3780aea1 > /dev/null
  echo "Created the OIDC provider for GitHub Actions"
fi

# 2. The role: only runs of $REPO on $BRANCH may assume it. GitHub names the repository in the token's
# subject as owner/repo, or as owner@<id>/repo@<id> when the repository uses immutable subject claims
# (Settings -> Actions -> OIDC), so the role accepts both forms.
SUBJECTS="\"repo:$REPO:ref:refs/heads/$BRANCH\""
if command -v gh > /dev/null && gh auth status > /dev/null 2>&1; then
  IDS="$(gh api "repos/$REPO" --jq '"\(.owner.id) \(.id)"' 2>/dev/null || true)"
  if [ -n "$IDS" ]; then
    OWNER_ID="${IDS% *}"
    REPO_ID="${IDS#* }"
    SUBJECTS="$SUBJECTS, \"repo:${REPO%/*}@$OWNER_ID/${REPO#*/}@$REPO_ID:ref:refs/heads/$BRANCH\""
  fi
fi
if [ "$SUBJECTS" = "\"repo:$REPO:ref:refs/heads/$BRANCH\"" ]; then
  echo "Couldn't look up $REPO's ids with the GitHub CLI, so the role accepts only the owner/repo subject." >&2
  echo "If the repository uses immutable subject claims, sign in with gh and run this again." >&2
fi

TRUST="$(cat << EOF
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": { "Federated": "$PROVIDER_ARN" },
      "Action": ["sts:AssumeRoleWithWebIdentity", "sts:TagSession"],
      "Condition": {
        "StringEquals": { "$OIDC_HOST:aud": "sts.amazonaws.com" },
        "StringEqualsIgnoreCase": { "$OIDC_HOST:sub": [$SUBJECTS] }
      }
    }
  ]
}
EOF
)"
if aws iam get-role --role-name "$ROLE_NAME" > /dev/null 2>&1; then
  aws iam update-assume-role-policy --role-name "$ROLE_NAME" --policy-document "$TRUST"
  echo "Updated role $ROLE_NAME"
else
  aws iam create-role --role-name "$ROLE_NAME" --assume-role-policy-document "$TRUST" \
    --description "GitHub Actions ($REPO, $BRANCH) starts and stops the DoubleAgent server" \
    --max-session-duration 3600 > /dev/null
  echo "Created role $ROLE_NAME"
fi

# 3. What the role may do
POLICY="$(cat << EOF
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "StartStopTheServer",
      "Effect": "Allow",
      "Action": ["ec2:StartInstances", "ec2:StopInstances"],
      "Resource": "arn:aws:ec2:$REGION:$ACCOUNT:instance/$INSTANCE_ID"
    },
    {
      "Sid": "DescribeInstances",
      "Effect": "Allow",
      "Action": ["ec2:DescribeInstances", "ec2:DescribeInstanceStatus"],
      "Resource": "*"
    }
  ]
}
EOF
)"
aws iam put-role-policy --role-name "$ROLE_NAME" --policy-name start-stop-instance --policy-document "$POLICY"
ROLE_ARN="$(aws iam get-role --role-name "$ROLE_NAME" --query Role.Arn --output text)"
echo "Role $ROLE_ARN may start and stop $INSTANCE_ID"

# 4. Repository secrets and variable
if command -v gh > /dev/null && gh auth status > /dev/null 2>&1; then
  gh secret set DA_AWS_ROLE_ARN --repo "$REPO" --body "$ROLE_ARN"
  gh secret set DA_INSTANCE_ID --repo "$REPO" --body "$INSTANCE_ID"
  gh variable set DA_AWS_REGION --repo "$REPO" --body "$REGION"
  echo "Done: set secrets DA_AWS_ROLE_ARN and DA_INSTANCE_ID and variable DA_AWS_REGION on $REPO."
else
  cat << EOF

Done in AWS. The GitHub CLI isn't signed in here, so add these in
https://github.com/$REPO/settings/secrets/actions :

  Secret    DA_AWS_ROLE_ARN = $ROLE_ARN
  Secret    DA_INSTANCE_ID  = $INSTANCE_ID
  Variable  DA_AWS_REGION   = $REGION
EOF
fi
