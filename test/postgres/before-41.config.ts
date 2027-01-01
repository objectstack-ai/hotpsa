import { defineStack } from '@objectstack/spec';
import config from '../../objectstack.config';
import projectStaffingHooks from '../../src/objects/project_staffing.hook';

/** The app as it was while a project could be Active without a manager, and a delivery project without a billing type. */
const added = new Set(projectStaffingHooks.map((hook) => hook.name));
export default defineStack({
  ...config,
  actions: [], // they stand in their objects by now
  hooks: config.hooks?.filter((hook) => !added.has(hook.name)),
  objects: config.objects?.map((object) => {
    if (object.name !== 'psa_project') return object;
    const { requiredWhen: _, ...billing_type } = object.fields.billing_type;
    return { ...object, fields: { ...object.fields, billing_type } };
  }),
});
