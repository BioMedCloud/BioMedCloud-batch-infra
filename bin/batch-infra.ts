#!/usr/bin/env node
import 'source-map-support/register';
import * as cdk from 'aws-cdk-lib';
import { BatchInfraStack } from '../lib/batch-infra-stack';
import { SizeTiersStack, findPlaceholders } from '../lib/size-tiers-stack';
import sizeTiersConfig from '../config/size-tiers.json';

const app = new cdk.App();
new BatchInfraStack(app, 'BioMedCloudBatchInfraStack', {
  description: 'This stack includes the Batch infrastructure for BioMedCloud',
  /* If you don't specify 'env', this stack will be environment-agnostic.
   * Account/Region-dependent features and context lookups will not work,
   * but a single synthesized template can be deployed anywhere. */
  /* Uncomment the next line to specialize this stack for the AWS Account
   * and Region that are implied by the current CLI configuration. */
  env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: process.env.CDK_DEFAULT_REGION },
  /* Uncomment the next line if you know exactly what Account and Region you
   * want to deploy the stack to. */
  // env: { account: "123456789012", region: "us-east-1" },
  /* For more information, see https://docs.aws.amazon.com/cdk/latest/guide/environments.html */
});

// A separate stack, so that it can be deployed without touching the resources above.
const placeholders = findPlaceholders(sizeTiersConfig);
if (placeholders.length > 0) {
  console.warn(
    `BioMedCloudSizeTiersStack is skipped, fill in config/size-tiers.json first: ${placeholders.join(', ')}`,
  );
} else {
  new SizeTiersStack(app, 'BioMedCloudSizeTiersStack', {
    description: 'Batch compute environments, queues and job definitions for size-aware selection',
    config: sizeTiersConfig,
    env: { account: process.env.CDK_DEFAULT_ACCOUNT, region: process.env.CDK_DEFAULT_REGION },
  });
}
