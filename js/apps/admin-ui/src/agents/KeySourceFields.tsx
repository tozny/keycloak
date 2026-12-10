// TozID: "How it signs in" fields of an agent (TozID Agent Identity design, section 4).
import {
  SelectControl,
  TextAreaControl,
  TextControl,
} from "@keycloak/keycloak-ui-shared";
import { useFormContext, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import type { AgentKeySource, AgentKeySourceType } from "./api";

export type KeySourceFormValues = {
  type: AgentKeySourceType;
  signingAlg: string;
  publicKeyPem: string;
  kid: string;
  keysJson: string;
  jwksUrl: string;
  spiffeId: string;
  identityProvider: string;
  subject: string;
};

export const keySourceDefaults: KeySourceFormValues = {
  type: "tozid_hosted",
  signingAlg: "ES256",
  publicKeyPem: "",
  kid: "",
  keysJson: "",
  jwksUrl: "",
  spiffeId: "",
  identityProvider: "",
  subject: "",
};

const keySourceTypes: AgentKeySourceType[] = [
  "tozid_hosted",
  "jwks_url",
  "public_key",
  "spiffe",
  "federated",
];

const signingAlgs = [
  "ES256",
  "ES384",
  "ES512",
  "EdDSA",
  "PS256",
  "PS384",
  "PS512",
  "RS256",
  "RS384",
  "RS512",
];

/** Reads a JWK, a list of JWKs or a JWKS document. */
function parseKeys(text: string): Record<string, unknown>[] | undefined {
  if (!text.trim()) {
    return undefined;
  }
  const parsed = JSON.parse(text);
  if (Array.isArray(parsed)) {
    return parsed;
  }
  if (Array.isArray(parsed?.keys)) {
    return parsed.keys;
  }
  return [parsed];
}

/** Converts the form values to the API's key source. Throws when the keys aren't JSON. */
export function toKeySource(values: KeySourceFormValues): {
  keySource: AgentKeySource;
  signingAlg?: string;
} {
  const federated = values.type === "spiffe" || values.type === "federated";
  const keySource: AgentKeySource = { type: values.type };
  switch (values.type) {
    case "tozid_hosted":
    case "public_key":
      keySource.keys = parseKeys(values.keysJson);
      keySource.public_key_pem = values.publicKeyPem.trim() || undefined;
      keySource.kid = values.kid.trim() || undefined;
      break;
    case "jwks_url":
      keySource.jwks_url = values.jwksUrl.trim();
      break;
    case "spiffe":
      keySource.spiffe_id = values.spiffeId.trim();
      keySource.identity_provider = values.identityProvider.trim();
      break;
    case "federated":
      keySource.subject = values.subject.trim();
      keySource.identity_provider = values.identityProvider.trim();
      break;
  }
  return { keySource, signingAlg: federated ? undefined : values.signingAlg };
}

/** Converts an agent's key source back to form values. */
export function fromKeySource(
  keySource?: AgentKeySource,
  signingAlg?: string,
): KeySourceFormValues {
  if (!keySource) {
    return keySourceDefaults;
  }
  return {
    ...keySourceDefaults,
    // Agents made outside the Agents API have no key source type.
    type: (keySource.type as AgentKeySourceType | "") || "tozid_hosted",
    signingAlg: signingAlg || "ES256",
    keysJson: keySource.keys?.length
      ? JSON.stringify({ keys: keySource.keys }, null, 2)
      : "",
    jwksUrl: keySource.type === "jwks_url" ? keySource.jwks_url || "" : "",
    spiffeId: keySource.spiffe_id || "",
    identityProvider: keySource.identity_provider || "",
    subject: keySource.subject || "",
  };
}

type KeySourceFieldsProps = {
  /** Prefix of the fields in the form, e.g. "keySource". */
  name: string;
  /** JWKS URL TozID serves for the agent, shown for TozID-hosted keys. */
  hostedJwksUrl?: string;
};

export const KeySourceFields = ({
  name,
  hostedJwksUrl,
}: KeySourceFieldsProps) => {
  const { t } = useTranslation();
  const { control } = useFormContext();
  const type = useWatch({
    control,
    name: `${name}.type`,
  }) as AgentKeySourceType;
  const usesKeys = type === "tozid_hosted" || type === "public_key";
  const federated = type === "spiffe" || type === "federated";

  return (
    <>
      <SelectControl
        name={`${name}.type`}
        label={t("tozAgentKeySource")}
        labelIcon={t("tozAgentKeySourceHelp")}
        controller={{ defaultValue: "tozid_hosted" }}
        options={keySourceTypes.map((value) => ({
          key: value,
          value: t(`tozAgentKeySourceType.${value}`),
        }))}
      />
      {!federated && (
        <SelectControl
          name={`${name}.signingAlg`}
          label={t("tozAgentSigningAlg")}
          labelIcon={t("tozAgentSigningAlgHelp")}
          controller={{ defaultValue: "ES256" }}
          options={signingAlgs}
        />
      )}
      {type === "tozid_hosted" && hostedJwksUrl && (
        <TextControl
          name={`${name}.hostedJwksUrl`}
          label={t("tozAgentHostedJwksUrl")}
          defaultValue={hostedJwksUrl}
          readOnlyVariant="default"
        />
      )}
      {usesKeys && (
        <>
          <TextAreaControl
            name={`${name}.publicKeyPem`}
            label={t("tozAgentPublicKeyPem")}
            labelIcon={t("tozAgentPublicKeyPemHelp")}
            rows={5}
          />
          <TextControl
            name={`${name}.kid`}
            label={t("tozAgentKeyId")}
            labelIcon={t("tozAgentKeyIdHelp")}
          />
          <TextAreaControl
            name={`${name}.keysJson`}
            label={t("tozAgentKeysJson")}
            labelIcon={t("tozAgentKeysJsonHelp")}
            rows={6}
          />
        </>
      )}
      {type === "jwks_url" && (
        <TextControl
          name={`${name}.jwksUrl`}
          label={t("tozAgentJwksUrl")}
          labelIcon={t("tozAgentJwksUrlHelp")}
          rules={{ required: t("required") }}
        />
      )}
      {type === "spiffe" && (
        <TextControl
          name={`${name}.spiffeId`}
          label={t("tozAgentSpiffeId")}
          labelIcon={t("tozAgentSpiffeIdHelp")}
          rules={{ required: t("required") }}
        />
      )}
      {type === "federated" && (
        <TextControl
          name={`${name}.subject`}
          label={t("tozAgentSubject")}
          labelIcon={t("tozAgentSubjectHelp")}
          rules={{ required: t("required") }}
        />
      )}
      {federated && (
        <TextControl
          name={`${name}.identityProvider`}
          label={t("tozAgentIdentityProvider")}
          labelIcon={t("tozAgentIdentityProviderHelp")}
          rules={{ required: t("required") }}
        />
      )}
    </>
  );
};
