import type { Translate } from "@/platform/i18n/translator";

export const CONNECTABLE_NETWORKS = ["GOOGLE_BUSINESS"] as const;

export type ConnectableNetwork = (typeof CONNECTABLE_NETWORKS)[number];

export function isConnectableNetwork(value: unknown): value is ConnectableNetwork {
  return typeof value === "string" && (CONNECTABLE_NETWORKS as readonly string[]).includes(value);
}

type CredentialFieldName = "clientId" | "clientSecret";

export type CredentialField = {
  name: CredentialFieldName;
  label: string;
  help: string;
  secret: boolean;
  required: boolean;
};

type GuideStep = {
  title: string;
  body: string;
  link?: { label: string; url: string };
  media?: string;
  caption?: string;
};

export type NetworkInfo = {
  label: string;
  purpose: string;
  tokenLabel: string;
  tokenHint: string;
  docsUrl: string;
  fields: CredentialField[];
  guide: GuideStep[];
  renewal: string;
};

type FieldSpec = { name: CredentialFieldName; secret: boolean; required: boolean; sharedGoogleApp?: boolean };
type StepSpec = { url?: string; media?: string; captioned?: boolean };
type NetworkSpec = { label: string; docsUrl: string; fields: FieldSpec[]; steps: StepSpec[] };

const OAUTH_PLAYGROUND = "https://developers.google.com/oauthplayground";
const GUIDE_MEDIA = "/app/guides/google-business";

const GOOGLE_APP_FIELDS: FieldSpec[] = [
  { name: "clientId", secret: false, required: false, sharedGoogleApp: true },
  { name: "clientSecret", secret: true, required: false, sharedGoogleApp: true },
];

const SPECS: Record<ConnectableNetwork, NetworkSpec> = {
  GOOGLE_BUSINESS: {
    label: "Google Business Profile",
    docsUrl: "https://developers.google.com/my-business/content/basic-setup",
    fields: GOOGLE_APP_FIELDS,
    steps: [
      { url: "https://developers.google.com/my-business/content/prereqs#request-access", media: `${GUIDE_MEDIA}/step-1.webp`, captioned: true },
      { url: "https://console.cloud.google.com/apis/library/mybusinessaccountmanagement.googleapis.com", media: `${GUIDE_MEDIA}/step-2.webp`, captioned: true },
      { url: "https://console.cloud.google.com/apis/library/mybusinessbusinessinformation.googleapis.com", media: `${GUIDE_MEDIA}/step-3.webp`, captioned: true },
      { url: "https://console.cloud.google.com/auth/overview/create", media: `${GUIDE_MEDIA}/step-4.webp`, captioned: true },
      { url: "https://console.cloud.google.com/auth/audience", media: `${GUIDE_MEDIA}/step-5.webp`, captioned: true },
      { url: "https://console.cloud.google.com/auth/clients/create", media: `${GUIDE_MEDIA}/step-6.webp`, captioned: true },
      { url: OAUTH_PLAYGROUND, media: `${GUIDE_MEDIA}/step-7.webp`, captioned: true },
      {},
    ],
  },
};

function guideStep(network: ConnectableNetwork, step: StepSpec, index: number, t: Translate): GuideStep {
  const key = `${network}.guia.p${index + 1}`;
  return {
    title: t(`${key}.titulo`),
    body: t(`${key}.texto`),
    ...(step.url ? { link: { label: t(`${key}.link`), url: step.url } } : {}),
    ...(step.media ? { media: step.media } : {}),
    ...(step.captioned ? { caption: t(`${key}.legenda`) } : {}),
  };
}

function credentialField(network: ConnectableNetwork, field: FieldSpec, t: Translate): CredentialField {
  const key = field.sharedGoogleApp ? `appGoogle.${field.name}` : `${network}.extras.${field.name}`;
  return { name: field.name, secret: field.secret, required: field.required, label: t(`${key}.rotulo`), help: t(`${key}.ajuda`) };
}

function networkInfo(network: ConnectableNetwork, t: Translate): NetworkInfo {
  const spec = SPECS[network];
  return {
    label: t(`${network}.name`),
    purpose: t(`${network}.paraQue`),
    tokenLabel: t(`${network}.rotuloToken`),
    tokenHint: t(`${network}.dicaToken`),
    docsUrl: spec.docsUrl,
    renewal: t(`${network}.renovacao`),
    fields: spec.fields.map((field) => credentialField(network, field, t)),
    guide: spec.steps.map((step, index) => guideStep(network, step, index, t)),
  };
}

export function networkCatalog(t: Translate): Record<ConnectableNetwork, NetworkInfo> {
  return Object.fromEntries(CONNECTABLE_NETWORKS.map((network) => [network, networkInfo(network, t)])) as Record<ConnectableNetwork, NetworkInfo>;
}

export const NETWORK_LABELS = Object.fromEntries(CONNECTABLE_NETWORKS.map((network) => [network, SPECS[network].label])) as Record<
  ConnectableNetwork,
  string
>;
