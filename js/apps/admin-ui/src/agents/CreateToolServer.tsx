// TozID: Add tool server form (TozID Agent Identity design, section 9.3).
import {
  FormSubmitButton,
  SwitchControl,
  TextAreaControl,
  TextControl,
  useAlerts,
} from "@keycloak/keycloak-ui-shared";
import {
  ActionGroup,
  AlertVariant,
  Button,
  Form,
  PageSection,
} from "@patternfly/react-core";
import { useEffect } from "react";
import { FormProvider, useForm, useWatch } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { ViewHeader } from "../components/view-header/ViewHeader";
import { useRealm } from "../context/realm-context/RealmContext";
import { AgentsUnavailable } from "./components";
import { toToolServerDetails, toTools } from "./routes";
import { useTozAgentsClient } from "./useTozAgentsClient";

type CreateToolServerForm = {
  name: string;
  serverId: string;
  description: string;
  url: string;
  import: boolean;
};

export default function CreateToolServer() {
  const { t } = useTranslation();
  const { realm } = useRealm();
  const navigate = useNavigate();
  const { addAlert, addError } = useAlerts();
  const client = useTozAgentsClient();
  const form = useForm<CreateToolServerForm>({
    mode: "onChange",
    defaultValues: { import: true },
  });
  const { getFieldState, setValue } = form;
  const name = useWatch({ control: form.control, name: "name" });

  useEffect(() => {
    if (name && !getFieldState("serverId").isDirty) {
      const slug = name
        .toLowerCase()
        .replace(/\(.*?\)/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 48);
      setValue("serverId", slug, { shouldValidate: true });
    }
  }, [name, getFieldState, setValue]);

  if (!client) {
    return <AgentsUnavailable />;
  }

  const save = async (values: CreateToolServerForm) => {
    try {
      const result = await client.createToolServer({
        server_id: values.serverId,
        name: values.name,
        description: values.description,
        url: values.url,
        import: values.import,
      });
      addAlert(t("tozToolServerAdded"), AlertVariant.success);
      if (result.import) {
        addAlert(
          t("tozToolServerImported", {
            created: result.import.created.length,
            skipped: result.import.skipped.length,
          }),
          result.import.created.length > 0
            ? AlertVariant.info
            : AlertVariant.warning,
        );
      }
      void navigate(
        toToolServerDetails({
          realm,
          serverId: result.tool_server.server_id,
          tab: "permissions",
        }),
      );
    } catch (error) {
      addError("tozToolServerAddError", error);
    }
  };

  return (
    <>
      <ViewHeader
        titleKey="tozToolServerAdd"
        subKey="tozToolServerAddExplain"
      />
      <PageSection variant="light">
        <FormProvider {...form}>
          <Form isHorizontal onSubmit={form.handleSubmit(save)}>
            <TextControl
              name="name"
              label={t("name")}
              labelIcon={t("tozToolServerNameHelp")}
              rules={{ required: t("required") }}
            />
            <TextControl
              name="serverId"
              label={t("tozToolServerId")}
              labelIcon={t("tozToolServerIdHelp")}
              rules={{
                required: t("required"),
                pattern: {
                  value: /^(tool-)?[a-z0-9]([a-z0-9-]{0,46}[a-z0-9])?$/,
                  message: t("tozToolServerIdInvalid"),
                },
              }}
            />
            <TextControl
              name="url"
              label={t("tozToolServerUrl")}
              labelIcon={t("tozToolServerUrlHelp")}
              rules={{
                required: t("required"),
                pattern: {
                  value:
                    /^https:\/\/[^\s?#]+$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/[^\s?#]*)?$/,
                  message: t("tozToolServerUrlInvalid"),
                },
              }}
            />
            <TextAreaControl name="description" label={t("description")} />
            <SwitchControl
              name="import"
              label={t("tozToolServerImport")}
              labelIcon={t("tozToolServerImportHelp")}
              labelOn={t("on")}
              labelOff={t("off")}
              defaultValue={true}
            />
            <ActionGroup>
              <FormSubmitButton formState={form.formState} allowNonDirty>
                {t("add")}
              </FormSubmitButton>
              <Button
                variant="link"
                onClick={() => navigate(toTools({ realm }))}
              >
                {t("cancel")}
              </Button>
            </ActionGroup>
          </Form>
        </FormProvider>
      </PageSection>
    </>
  );
}
