import * as cdk from 'aws-cdk-lib';
import { Construct } from 'constructs';
import * as batch from 'aws-cdk-lib/aws-batch';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as secretsmanager from 'aws-cdk-lib/aws-secretsmanager';
import { snakeToPascalCase } from './utils';

export interface SizeTiersConfig {
  vpcId: string;
  /** Subnets with internet access through a NAT gateway, e.g. those of SMLMComputeEnvironment. */
  subnetIds: string[];
  jobRoleName: string;
  /** Null if the current job definition has no execution role. */
  executionRoleName: string | null;
  /** Null if the current job definition doesn't inject the environment variable SECRET. */
  containerSecretName: string | null;
  /** It has to hold the archive, the extracted files and the output. */
  rootVolumeGiB: number;
  tiers: {
    instanceType: string;
    name: string;
    vcpus: number;
    memoryMiB: number;
    gpus: number;
    /** Limit of the compute environment. The two GPU tiers have 256 in total. */
    maxvCpus: number;
  }[];
  algorithms: { id: string; image: string }[];
}

export function findPlaceholders(config: SizeTiersConfig): string[] {
  return JSON.stringify(config).match(/REPLACE_WITH_\w+/g) ?? [];
}

interface SizeTiersStackProps extends cdk.StackProps {
  config: SizeTiersConfig;
}

/**
 * One compute environment and one job queue for each instance type, and one job definition for each
 * algorithm and instance type. The resources of `BatchInfraStack` are referred to by ID or name,
 * so deploying this stack never changes them.
 *
 * The names must match `config/resource-selection.json` in the `BioMedCloud-lambda-infra` repo.
 */
export class SizeTiersStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: SizeTiersStackProps) {
    super(scope, id, props);
    const { config } = props;

    const instanceRole = new iam.Role(this, 'InstanceRole', {
      assumedBy: new iam.ServicePrincipal('ec2.amazonaws.com'),
      description: 'Role of the EC2 instances in the BioMedCloud size tiers',
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName(
          'service-role/AmazonEC2ContainerServiceforEC2Role',
        ),
      ],
    });
    const instanceProfile = new iam.CfnInstanceProfile(this, 'InstanceProfile', {
      roles: [instanceRole.roleName],
    });

    // Only outbound traffic is allowed, which is the default when no ingress rule is given.
    const securityGroup = new ec2.CfnSecurityGroup(this, 'SecurityGroup', {
      groupDescription: 'BioMedCloud size tiers',
      vpcId: config.vpcId,
    });

    const launchTemplate = new ec2.CfnLaunchTemplate(this, 'LaunchTemplate', {
      launchTemplateData: {
        blockDeviceMappings: [
          {
            deviceName: '/dev/xvda',
            ebs: { volumeSize: config.rootVolumeGiB, volumeType: 'gp3', encrypted: true },
          },
        ],
      },
    });

    for (const tier of config.tiers) {
      const computeEnvironment = new batch.CfnComputeEnvironment(
        this,
        `${tier.name}ComputeEnvironment`,
        {
          computeEnvironmentName: `BioMedCloud${tier.name}ComputeEnvironment`,
          type: 'MANAGED',
          state: 'ENABLED',
          replaceComputeEnvironment: false,
          computeResources: {
            type: 'EC2', // on-demand, as in the benchmark
            allocationStrategy: 'BEST_FIT_PROGRESSIVE',
            // exactly one type, so that the job can't run on any other
            instanceTypes: [tier.instanceType],
            minvCpus: 0,
            maxvCpus: tier.maxvCpus,
            subnets: config.subnetIds,
            securityGroupIds: [securityGroup.attrGroupId],
            instanceRole: instanceProfile.attrArn,
            launchTemplate: {
              launchTemplateId: launchTemplate.ref,
              version: launchTemplate.attrLatestVersionNumber,
            },
            ec2Configuration: [{ imageType: tier.gpus > 0 ? 'ECS_AL2023_NVIDIA' : 'ECS_AL2023' }],
          },
        },
      );
      computeEnvironment.node.addDependency(instanceRole);

      new batch.CfnJobQueue(this, `${tier.name}JobQueue`, {
        jobQueueName: `BioMedCloud${tier.name}JobQueue`,
        priority: 1,
        computeEnvironmentOrder: [
          { order: 1, computeEnvironment: computeEnvironment.attrComputeEnvironmentArn },
        ],
      });

      for (const algorithm of config.algorithms) {
        const name = `${snakeToPascalCase(algorithm.id)}${tier.name}`;
        const resourceRequirements = [
          { type: 'VCPU', value: String(tier.vcpus) },
          { type: 'MEMORY', value: String(tier.memoryMiB) },
        ];
        if (tier.gpus > 0) {
          resourceRequirements.push({ type: 'GPU', value: String(tier.gpus) });
        }
        const roleArn = (roleName: string) => `arn:${this.partition}:iam::${this.account}:role/${roleName}`;

        new batch.CfnJobDefinition(this, `${name}JobDefinition`, {
          jobDefinitionName: `BioMedCloud${name}JobDefinition`,
          type: 'container',
          platformCapabilities: ['EC2'],
          containerProperties: {
            image: algorithm.image,
            resourceRequirements,
            jobRoleArn: roleArn(config.jobRoleName),
            executionRoleArn: config.executionRoleName
              ? roleArn(config.executionRoleName)
              : undefined,
            secrets: config.containerSecretName
              ? [
                  {
                    name: 'SECRET',
                    valueFrom: secretsmanager.Secret.fromSecretNameV2(
                      this,
                      `${name}Secret`,
                      config.containerSecretName,
                    ).secretArn,
                  },
                ]
              : undefined,
          },
        });
      }
    }
  }
}
