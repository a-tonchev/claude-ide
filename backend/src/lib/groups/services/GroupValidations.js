import GroupSchemaFields from '../schema/GroupSchemaFields';

const { name, draft, items } = GroupSchemaFields;

const CreateGroupSchema = {
  bsonType: 'object',
  required: ['name', 'items'],
  additionalProperties: false,
  properties: {
    name,
    draft,
    items,
  },
};

const UpdateGroupSchema = {
  bsonType: 'object',
  additionalProperties: false,
  properties: {
    _id: { bsonType: 'string' },
    name,
    draft,
    items,
  },
};

// A card field without a value (e.g. executionProfileId when no execution profiles
// exist) arrives as null; the schema wants a string or nothing, so it is dropped.
function dropEmptyItemFields(body) {
  if (!Array.isArray(body?.items)) return;
  body.items = body.items.map(item => (item && typeof item === 'object'
    ? Object.fromEntries(Object.entries(item).filter(([, value]) => value !== null && value !== undefined))
    : item));
}

const GroupValidations = {
  validateCreate(ctx) {
    dropEmptyItemFields(ctx.request.body);
    return ctx.modS.validations.validateSchema(
      ctx,
      ctx.request.body,
      CreateGroupSchema,
    );
  },

  validateUpdate(ctx) {
    dropEmptyItemFields(ctx.request.body);
    return ctx.modS.validations.validateSchema(
      ctx,
      ctx.request.body,
      UpdateGroupSchema,
    );
  },
};

export default GroupValidations;
