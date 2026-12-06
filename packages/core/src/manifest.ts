import { defineModule } from "./modules.ts";

export const profilesModule = defineModule({
  id: "profiles",
  title: "Member profiles",
  description: "Community questions and member-controlled public pages.",
  dependsOn: [],
  stage: "Private drafts and selected public fields",
});

export const emailModule = defineModule({
  id: "email",
  title: "Community email",
  description: "Reviewed invitations and list preferences.",
  dependsOn: [],
  stage: "Delivery is not connected",
});

export const profileExchangeModule = defineModule({
  id: "profile-exchange",
  title: "Profile exchange",
  description: "Member-selected profile snapshots between communities.",
  dependsOn: ["profiles"],
  stage: "Selected-field JSON export and private snapshot import",
});
