import * as cdk from 'aws-cdk-lib';
import { Construct } from 'constructs';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as batch from 'aws-cdk-lib/aws-batch';
import * as ecs from 'aws-cdk-lib/aws-ecs';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
import { snakeToPascalCase } from './utils';

interface AlgorithmConfig {
  id: string;
  imageTag: string;
  memory: number;
  cpu: number;
  gpu?: number;
}

const algorithms: AlgorithmConfig[] = [
  { id: 'mock', imageTag: 'mock', memory: 10240, cpu: 7 },
  { id: 'two_d_gaussian', imageTag: 'two_d_gaussian', memory: 10240, cpu: 7 },
  { id: 'inspr_biplane', imageTag: 'inspr_biplane', memory: 30720, cpu: 7, gpu: 1 },
  { id: 'resnet50', imageTag: 'resnet50', memory: 30720, cpu: 7, gpu: 1 },
  { id: 'spleen_seg', imageTag: 'spleen_seg', memory: 30720, cpu: 7, gpu: 1 },
];

export class BatchInfraStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // Setting `natGateways` = 0 would cause Batch job to be stuck in "RUNNABLE" status without status reason.
    const batchVpc = new ec2.Vpc(this, 'BioMedBatchVpc');

    // This version of CDK runs the helper function of the VPC on Node.js 18, which Lambda has deprecated.
    // It exists only with the flag "@aws-cdk/aws-ec2:restrictDefaultSecurityGroup" in cdk.json.
    const vpcHelper = this.node
      .tryFindChild('Custom::VpcRestrictDefaultSGCustomResourceProvider')
      ?.node.findChild('Handler') as cdk.CfnResource | undefined;
    vpcHelper?.addPropertyOverride('Runtime', 'nodejs24.x');

    const executionRole = new iam.Role(this, 'BioMedEcsEc2ContainerExecutionRole', {
      roleName: 'BioMedEcsEc2ContainerExecutionRole',
      assumedBy: new iam.ServicePrincipal('ecs-tasks.amazonaws.com'), // Define which AWS service can assume this role.
      description: 'Execution Role for BioMed ECS EC2 Container',
      managedPolicies: [
        iam.ManagedPolicy.fromManagedPolicyArn(
          this,
          'BioMedEcsEc2Container_AppRunnerServicePolicyForECRAccess',
          'arn:aws:iam::aws:policy/service-role/AWSAppRunnerServicePolicyForECRAccess',
        ),
        iam.ManagedPolicy.fromManagedPolicyArn(
          this,
          'BioMedEcsEc2Container_CloudWatchFullAccess',
          'arn:aws:iam::aws:policy/CloudWatchFullAccess',
        ),
      ],
    });

    const jobRole = new iam.Role(this, 'BioMedEcsEc2ContainerJobRole', {
      roleName: 'BioMedEcsEc2ContainerJobRole',
      assumedBy: new iam.ServicePrincipal('ecs-tasks.amazonaws.com'), // Define which AWS service can assume this role.
      description: 'Job Role for BioMed ECS EC2 Container',
      managedPolicies: [
        iam.ManagedPolicy.fromManagedPolicyArn(
          this,
          'BioMedEcsEc2Container_S3FullAccess',
          'arn:aws:iam::aws:policy/AmazonS3FullAccess',
        ), // Attach a managed policy
      ],
    });

    const containerSecret = secretsmanager.Secret.fromSecretNameV2(
      this,
      'containerSecret',
      'container',
    );

    for (const alg of algorithms) {
      const algName = snakeToPascalCase(alg.id);
      const containerDefinition = new batch.EcsEc2ContainerDefinition(
        this,
        `BioMed${algName}ContainerDefinition`,
        {
          image: ecs.ContainerImage.fromRegistry(
            `${this.account}.dkr.ecr.${this.region}.amazonaws.com/smlm-cloud-batch:${alg.imageTag}`,
          ),
          memory: cdk.Size.mebibytes(alg.memory),
          cpu: alg.cpu,
          gpu: alg.gpu,
          executionRole: executionRole,
          jobRole: jobRole,
          // According to docs, "sensitive data is injected into your job when the job is initially started."
          // This means that the injected value is NOT the value when the CDK stack is deployed.
          // Therefore, we can update the value of the secret after the CDK stack is deployed, and the container
          // created afterwards will use the updated value of the secret.
          secrets: {
            // Note that `batch.Secret` (representing a secret env var) is different from `secretsmanager.Secret`.
            SECRET: batch.Secret.fromSecretsManager(containerSecret),
          },
        },
      );

      new batch.EcsJobDefinition(this, `BioMed${algName}JobDefinition`, {
        jobDefinitionName: `BioMed${algName}JobDefinition`,
        container: containerDefinition,
      });
    }

    const computeEnvironment = new batch.ManagedEc2EcsComputeEnvironment(
      this,
      'BioMedComputeEnvironment',
      {
        computeEnvironmentName: 'BioMedComputeEnvironment',
        vpc: batchVpc,
        // By default, `optimal` will be added to `instanceTypes`,
        // so the actual instance used may not be among the types specified here.
        instanceTypes: [new ec2.InstanceType('c4.2xlarge'), new ec2.InstanceType('g5.2xlarge')],
        maxvCpus: 256,
        minvCpus: 0,
      },
    );

    new batch.JobQueue(this, 'BioMedJobQueue', {
      jobQueueName: 'BioMedJobQueue',
      computeEnvironments: [
        {
          computeEnvironment: computeEnvironment,
          order: 1,
        },
      ],
      priority: 1,
    });
  }
}
