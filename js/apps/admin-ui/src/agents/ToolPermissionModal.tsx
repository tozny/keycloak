// TozID: Create or edit a tool permission (TozID Agent Identity design, sections 9.4 and 9.5).
import {
  SelectControl,
  SelectVariant,
  SwitchControl,
  TextAreaControl,
  TextControl,
  useAlerts,
} from "@keycloak/keycloak-ui-shared";
import {
  AlertVariant,
  Button,
  Form,
  Modal,
  ModalVariant,
} from "@patternfly/react-core";
import { useEffect } from "react";
import { FormProvider, useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import type { RiskLevel, ToolPermission, TozAgentsClient } from "./api";
import { riskLevels } from "./components";
import { useRolesAndGroups } from "./CreateAgent";

type PermissionForm = {
  permissionId?: string;
  name: string;
  action: string;
  consentText: string;
  risk: RiskLevel;
  roles: string[];
  needsReview: boolean;
};

type ToolPermissionModalProps = {
  client: TozAgentsClient;
  serverId: string;
  /** The permission to edit; a new one is created when absent. */
  permission?: ToolPermission;
  onClose: () => void;
  onSaved: () => void;
};

const serverSlug = (serverId: string) => serverId.replace(/^tool-/, "");

export const ToolPermissionModal = ({
  client,
  serverId,
  permission,
  onClose,
  onSaved,
}: ToolPermissionModalProps) => {
  const { t } = useTranslation();
  const { addAlert, addError } = useAlerts();
  const { roles } = useRolesAndGroups();
  const isNew = !permission;
  const form = useForm<PermissionForm>({
    mode: "onChange",
    defaultValues: {
      name: permission?.name ?? "",
      action: permission ? permission.permission_id.split(":")[1] : "",
      consentText: permission?.consent_text ?? "",
      risk: permission?.risk ?? "medium",
      roles: permission?.roles ?? [],
      needsReview: permission?.needs_review ?? false,
    },
  });
  const { getFieldState, setValue } = form;
  const name = useWatch({ control: form.control, name: "name" });
  const action = useWatch({ control: form.control, name: "action" });

  // Suggest the scope ID's action from the name until the admin edits it.
  useEffect(() => {
    if (isNew && name && !getFieldState("action").isDirty) {
      setValue(
        "action",
        name
          .toLowerCase()
          .replace(/[^a-z0-9_.-]+/g, "-")
          .replace(/^-+|-+$/g, ""),
        { shouldValidate: true },
      );
    }
  }, [name, isNew, getFieldState, setValue]);

  const save = async (values: PermissionForm) => {
    try {
      if (isNew) {
        await client.createToolPermission(serverId, {
          action: values.action,
          name: values.name,
          consent_text: values.consentText,
          risk: values.risk,
          roles: values.roles,
        });
        addAlert(t("tozPermissionCreated"), AlertVariant.success);
      } else {
        await client.updateToolPermission(serverId, permission.permission_id, {
          name: values.name,
          consent_text: values.consentText,
          risk: values.risk,
          roles: values.roles,
          needs_review: values.needsReview,
        });
        addAlert(t("tozPermissionSaved"), AlertVariant.success);
      }
      onSaved();
    } catch (error) {
      addError(
        isNew ? "tozPermissionCreateError" : "tozPermissionSaveError",
        error,
      );
    }
  };

  return (
    <Modal
      variant={ModalVariant.medium}
      title={isNew ? t("tozPermissionCreate") : t("tozPermissionEdit")}
      isOpen
      onClose={onClose}
      actions={[
        <Button
          key="save"
          data-testid="savePermission"
          isDisabled={!form.formState.isValid}
          onClick={form.handleSubmit(save)}
        >
          {isNew ? t("create") : t("save")}
        </Button>,
        <Button key="cancel" variant="link" onClick={onClose}>
          {t("cancel")}
        </Button>,
      ]}
    >
      <FormProvider {...form}>
        <Form isHorizontal onSubmit={form.handleSubmit(save)}>
          <TextControl
            name="name"
            label={t("name")}
            labelIcon={t("tozPermissionNameHelp")}
            rules={{ required: t("required") }}
          />
          <TextAreaControl
            name="consentText"
            label={t("tozPermissionConsentText")}
            labelIcon={t("tozPermissionConsentTextHelp")}
            rules={{ required: t("required") }}
          />
          {isNew ? (
            <TextControl
              name="action"
              label={t("tozPermissionId")}
              labelIcon={t("tozPermissionIdHelp")}
              helperText={`${serverSlug(serverId)}:${action || "…"}`}
              rules={{
                required: t("required"),
                pattern: {
                  value: /^[a-z0-9][a-z0-9_.-]{0,62}$/,
                  message: t("tozPermissionIdInvalid"),
                },
              }}
            />
          ) : (
            <TextControl
              name="permissionId"
              label={t("tozPermissionId")}
              labelIcon={t("tozPermissionIdPermanent")}
              defaultValue={permission.permission_id}
              isDisabled
            />
          )}
          <SelectControl
            name="risk"
            label={t("tozRisk")}
            labelIcon={t("tozPermissionRiskHelp")}
            controller={{ defaultValue: "medium" }}
            options={riskLevels.map((risk) => ({
              key: risk,
              value: t(`tozRisk.${risk}`),
            }))}
          />
          <SelectControl
            name="roles"
            label={t("tozPermissionRoles")}
            labelIcon={t("tozPermissionRolesHelp")}
            variant={SelectVariant.typeaheadMulti}
            controller={{ defaultValue: [] }}
            options={roles}
          />
          {!isNew && permission.needs_review && (
            <SwitchControl
              name="needsReview"
              label={t("tozPermissionNeedsReview")}
              labelIcon={t("tozPermissionNeedsReviewHelp")}
              labelOn={t("on")}
              labelOff={t("off")}
            />
          )}
        </Form>
      </FormProvider>
    </Modal>
  );
};
