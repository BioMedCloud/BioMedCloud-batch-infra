import * as cdk from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import * as BatchInfra from '../lib/batch-infra-stack';
import { SizeTiersConfig, SizeTiersStack, findPlaceholders } from '../lib/size-tiers-stack';
import committedConfig from '../config/size-tiers.json';

const config: SizeTiersConfig = {
  ...committedConfig,
  vpcId: 'vpc-1',
  subnetIds: ['subnet-1'],
  executionRoleName: null,
  containerSecretName: null,
  algorithms: [{ id: 'two_d_gaussian', image: 'example.com/image:tag' }],
};

const synth = (overrides: Partial<SizeTiersConfig> = {}) =>
  Template.fromStack(
    new SizeTiersStack(new cdk.App(), 'Test', { config: { ...config, ...overrides } }),
  );

test('default stack keeps the deployed names', () => {
  const template = Template.fromStack(new BatchInfra.BatchInfraStack(new cdk.App(), 'MyTestStack'));
  template.hasResourceProperties('AWS::Batch::JobQueue', { JobQueueName: 'BioMedJobQueue' });
  template.hasResourceProperties('AWS::Batch::JobDefinition', {
    JobDefinitionName: 'BioMedTwoDGaussianJobDefinition',
  });
});

test.each([
  ['c7i.xlarge', 'C7iXlarge', '4', '7000', undefined, 'ECS_AL2023', 256],
  ['g6.xlarge', 'G6Xlarge', '4', '15000', '1', 'ECS_AL2023_NVIDIA', 128],
  ['g6.4xlarge', 'G64xlarge', '16', '60000', '1', 'ECS_AL2023_NVIDIA', 128],
])('%s tier', (instanceType, name, vcpus, memory, gpus, imageType, maxvCpus) => {
  const template = synth();
  template.hasResourceProperties('AWS::Batch::ComputeEnvironment', {
    ComputeEnvironmentName: `BioMedCloud${name}ComputeEnvironment`,
    ComputeResources: Match.objectLike({
      InstanceTypes: [instanceType],
      MinvCpus: 0,
      MaxvCpus: maxvCpus,
      Ec2Configuration: [{ ImageType: imageType }],
    }),
  });
  template.hasResourceProperties('AWS::Batch::JobQueue', {
    JobQueueName: `BioMedCloud${name}JobQueue`,
  });
  template.hasResourceProperties('AWS::Batch::JobDefinition', {
    JobDefinitionName: `BioMedCloudTwoDGaussian${name}JobDefinition`,
    ContainerProperties: Match.objectLike({
      ResourceRequirements: [
        { Type: 'VCPU', Value: vcpus },
        { Type: 'MEMORY', Value: memory },
        ...(gpus ? [{ Type: 'GPU', Value: gpus }] : []),
      ],
      Secrets: Match.absent(),
      ExecutionRoleArn: Match.absent(),
    }),
  });
});

test('secret and execution role are optional', () => {
  synth({ containerSecretName: 'container', executionRoleName: 'role' }).hasResourceProperties(
    'AWS::Batch::JobDefinition',
    {
      ContainerProperties: Match.objectLike({
        Secrets: [Match.objectLike({ Name: 'SECRET' })],
        ExecutionRoleArn: Match.anyValue(),
      }),
    },
  );
});

test('placeholders are detected', () => {
  expect(findPlaceholders({ ...config, vpcId: 'REPLACE_WITH_VPC_ID' })).toEqual([
    'REPLACE_WITH_VPC_ID',
  ]);
  expect(findPlaceholders(config)).toEqual([]);
});
