import { PROFILE_FIELDS } from "@gouplift/shared/organization-profile-fields";
import { literalUnion } from "./organizationValidators";

// Derived from the list the screens use, so a field added there is accepted here.
export const profileFieldValidator = literalUnion(PROFILE_FIELDS);
