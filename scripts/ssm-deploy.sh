#!/bin/bash
set -e
IID="$1"
ID=$(aws ssm send-command --instance-ids "$IID" --document-name AWS-RunShellScript \
  --parameters 'commands=["sudo -iu ubuntu bash /home/ubuntu/app/deploy.sh"]' \
  --timeout-seconds 1500 --query Command.CommandId --output text)
for i in $(seq 1 150); do
  S=$(aws ssm get-command-invocation --command-id "$ID" --instance-id "$IID" --query Status --output text 2>/dev/null || echo Pending)
  echo "status: $S"
  case "$S" in
    Success) exit 0 ;;
    Failed|Cancelled|TimedOut)
      aws ssm get-command-invocation --command-id "$ID" --instance-id "$IID" --query StandardErrorContent --output text
      exit 1 ;;
  esac
  sleep 10
done
exit 1