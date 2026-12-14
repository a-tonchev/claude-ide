import CommonSchemaFields from '#modules/validation/CommonSchemaFields';
import { AiProviders, InstanceTypes } from '../enums/InstanceEnums';

const { date } = CommonSchemaFields;
const nullableString = { bsonType: ['string', 'null'] };

// One document per AI instance, running or remembered. _id is the instance id (a
// UUID string), reused on resume so the instance's messages and plans stay linked.
const InstanceSchema = {
  bsonType: 'object',
  required: ['_id', 'type'],
  oneOf: [
    {
      properties: { type: { enum: Object.values(InstanceTypes) } },
      required: ['provider', 'cwd', 'status', 'createdAt', 'updatedAt'],
    },
    // Terminals exist only for crash cleanup, never for resume.
    { properties: { type: { enum: ['terminal'] } }, required: ['trackedPids'] },
  ],
  additionalProperties: false,
  properties: {
    _id: { bsonType: 'string' },
    type: { bsonType: 'string' },
    trackedPids: {
      bsonType: 'array',
      items: {
        bsonType: 'object',
        required: ['pid', 'created'],
        properties: { pid: { bsonType: 'int' }, created: { bsonType: 'number' } },
      },
    },
    provider: { enum: Object.values(AiProviders) },
    sessionId: nullableString,
    executionProfileId: nullableString,
    projectId: nullableString,
    projectName: nullableString,
    title: nullableString,
    cwd: { bsonType: 'string' },
    groupId: nullableString,
    savedItemId: nullableString,
    flagIds: { bsonType: 'array', items: { bsonType: 'string' } },
    status: { bsonType: 'string' },
    pendingInput: { bsonType: ['object', 'null'] },
    resumeError: nullableString,
    // Saved instances are never deleted by Stop, Delete group or restarts, only from the Saved list
    saved: { bsonType: 'bool' },
    startedAt: date,
    lastActiveAt: date,
    createdAt: date,
    updatedAt: date,
  },
};

export default InstanceSchema;
