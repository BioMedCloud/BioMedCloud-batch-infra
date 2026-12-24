# Batch-Infra

This is the code repo for the AWS Batch CDK of BioMedCloud, a cloud computing platform for biomedical image analysis. See [BioMedCloud](https://github.com/BioMedCloud) for an overview of all components.

It has two stacks:

- `SMLMCloudBatchInfraStack`: the VPC, roles, default queue and default job definitions.
- `BioMedCloudSizeTiersStack`: one compute environment, queue and set of job definitions for each instance type, used for size-aware selection by [`BioMedCloud-lambda-infra`](https://github.com/BioMedCloud/BioMedCloud-lambda-infra). Fill in `config/size-tiers.json` first, then run `npx cdk deploy BioMedCloudSizeTiersStack`.

Always give the name of the stack when deploying. Run `npx cdk diff SMLMCloudBatchInfraStack` before deploying that stack, because it overwrites changes made in the AWS console.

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

`SMLMCloudBatchInfraStack` expects the images in the ECR repository `smlm-cloud-batch` (built from [`BioMedCloud-batch`](https://github.com/BioMedCloud/BioMedCloud-batch)) and a secret named `container`.

The `cdk.json` file tells the CDK Toolkit how to execute your app.

## Useful commands

- `npm run build` compile typescript to js
- `npm run watch` watch for changes and compile
- `npm run test` perform the jest unit tests
- `npx cdk deploy` deploy this stack to your default AWS account/region
- `npx cdk diff` compare deployed stack with current state
- `npx cdk synth` emit the synthesized CloudFormation template

## Installation

Install dependencies:

```shell
# install and use the node version specified in `.nvmrc`
nvm install

# install TypeScript and AWS CDK CLI globally
npm install -g typescript aws-cdk

# install packages
npm i
```

Install AWS CLI according to [the user guide](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html).

Configure it use the following command and follow the prompts:

```shell
aws configure
```

During this you will set the default region name.

## Bootstrapping

A prerequisite for deployment is bootstrapping.

To bootstrap your environment, run:

```shell
npx cdk bootstrap
```

Bootstrapping only needs to be done once for an environment, that is,
once per 12-digit AWS account and region combination.

## Deployment

Remember to use the specified node version:

```shell
nvm use
```

Build the project and deploy the stack:

```shell
# run the tests
npm test

# show what would change
npx cdk diff BioMedCloudSizeTiersStack

# deploy the stack to AWS
npx cdk deploy BioMedCloudSizeTiersStack
```

## License

Licensed under the [Apache License 2.0](LICENSE).
