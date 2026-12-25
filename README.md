# BioMedCloud batch-infra

AWS CDK app that deploys the AWS Batch resources of BioMedCloud, a cloud computing platform for biomedical image analysis. See [BioMedCloud](https://github.com/BioMedCloud) for an overview of all components.

It has two stacks:

| Stack | Contents |
| --- | --- |
| `BioMedCloudBatchInfraStack` | The VPC, roles, default queue and default job definitions. |
| `BioMedCloudSizeTiersStack` | One compute environment, queue and set of job definitions for each instance type, used for size-aware selection by [`lambda-infra`](https://github.com/BioMedCloud/lambda-infra). |

## Configuration

No environment variables need to be set. The CDK CLI sets `CDK_DEFAULT_ACCOUNT` and `CDK_DEFAULT_REGION` from the current AWS profile.

`config/size-tiers.json` configures `BioMedCloudSizeTiersStack`, which is skipped while a value starts with `REPLACE_WITH_`:

| Field | Value |
| --- | --- |
| `vpcId`, `subnetIds` | VPC and subnets for the instances. The subnets need access to the internet. |
| `jobRoleName` | IAM role used by the containers to access S3. |
| `executionRoleName` | IAM role used to pull the image and read the secret, or `null`. |
| `containerSecretName` | Secret in Secrets Manager that is passed to the container as `SECRET`, or `null`. |
| `tiers` | Instance type, resources of each job, and maximum number of vCPUs of each compute environment. |
| `algorithms` | ID and image URI of each algorithm. |

The filled-in file contains information about your AWS account. Don't commit it to a public repository.

`BioMedCloudBatchInfraStack` expects the images in the ECR repository `smlm-cloud-batch` (built from [`batch`](https://github.com/BioMedCloud/batch)) and a secret named `container`.

## Setup

Requires nvm and the [AWS CLI](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html).

```shell
nvm install                         # install the Node version in .nvmrc
npm install -g typescript aws-cdk
npm install
aws configure                       # set the credentials and default region
npx cdk bootstrap                   # once per AWS account and region
```

## Deployment

Fill in `config/size-tiers.json` before deploying `BioMedCloudSizeTiersStack`.

```shell
nvm use
npm test
npx cdk diff <stack>     # show what would change
npx cdk deploy <stack>
```

`<stack>` is `BioMedCloudSizeTiersStack` or `BioMedCloudBatchInfraStack`. Always run `cdk diff` before deploying `BioMedCloudBatchInfraStack`, because it overwrites changes made in the AWS console.

## Other commands

| Command | Description |
| --- | --- |
| `npm run build` | Compile TypeScript to JavaScript. |
| `npm run watch` | Compile on every change. |
| `npx cdk synth <stack>` | Print the CloudFormation template. |

## License

Licensed under the [Apache License 2.0](LICENSE).
