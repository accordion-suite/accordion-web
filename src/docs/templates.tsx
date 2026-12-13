// Templates (decision 30, step 8): the row of templates on Docs' home, the
// template gallery, and **Save as template**. A template is a document; one
// of Docs' own, or one in someone's **Templates** folder. Choosing one
// opens a new document that starts with its contents, as a draft in the
// browser until something changes, as **Blank document** does.

import { useEffect, useState } from "preact/hooks";

import { NameDialog } from "../drive/dialogs.tsx";
import { MoreIcon } from "../drive/icons.tsx";
import { type MessageKey, t } from "../i18n.ts";
import { Menu, type MenuPlace } from "../shell/menu.tsx";
import { PageTitle } from "../shell/page.tsx";
import { followLink, navigate } from "../shell/router.ts";
import {
  type BuiltInTemplate,
  type DocumentInfo,
  documentPath,
  inFolder,
  knownSettings,
  listTemplates,
  loadSettings,
  NEW_DOCUMENT_PATH,
  saveAsTemplate,
  TEMPLATES_PATH,
  type TemplateGroup,
  type TemplateSource,
  type TemplatesView,
  templateDraftPath,
} from "./docs-api.ts";
import { DocIcon } from "./icons.tsx";
import { homeRow } from "./home-row.ts";
import { builtInPreview, documentPreview, PagePreview, type PreviewSource } from "./page-preview.tsx";

/** Whether the home row showed last time, so it doesn't flash in or out
 * while the settings load. */
const SHOWN_KEY = "accordion.docs.showTemplates";

const GROUPS: TemplateGroup[] = ["personal", "work", "home"];

/** A built-in template's name, which a new document from it takes too. */
export function builtInName(id: string): string {
  return t(`docs.template.${id}` as MessageKey);
}

/** A document's name without `.html`, as a template's name. */
export function templateName(document: DocumentInfo): string {
  return document.name.replace(/\.html$/i, "");
}

let gallery: Promise<TemplatesView> | null = null;

/** The gallery, fetched once a page and again after a change. */
function useTemplates(): { templates: TemplatesView | null; failed: boolean } {
  const [templates, setTemplates] = useState<TemplatesView | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let current = true;
    gallery ??= listTemplates();
    gallery.then(
      (found) => current && setTemplates(found),
      () => {
        gallery = null;
        if (current) setFailed(true);
      },
    );
    return () => {
      current = false;
    };
  }, []);
  return { templates, failed };
}

/** Forgets the gallery, after a template was added. */
export function templatesChanged() {
  gallery = null;
}

/** Whether the reader wants **Start a new document** on Docs' home, as
 * Google Docs' **Display recent templates on home screens**. */
export function rememberShown(shown: boolean) {
  if (shown) localStorage.removeItem(SHOWN_KEY);
  else localStorage.setItem(SHOWN_KEY, "no");
}

function useShown(): boolean {
  const [shown, setShown] = useState(() => knownSettings()?.show_templates ?? localStorage.getItem(SHOWN_KEY) !== "no");
  useEffect(() => {
    let current = true;
    loadSettings().then(
      (settings) => {
        rememberShown(settings.show_templates);
        if (current) setShown(settings.show_templates);
      },
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, []);
  return shown;
}

/** **Start a new document** on Docs' home: Blank document, the templates
 * the reader used last, then Docs' own, and the way to the gallery. With
 * templates hidden, only Blank document, as in Google Docs. */
/** The row of a blank document and templates. On a folder's page, `folder`
 * is where new documents go. */
export function StartRow({ folder = null }: { folder?: string | null } = {}) {
  const { templates } = useTemplates();
  const shown = useShown();
  return (
    <section class="docs-start" aria-labelledby="docs-start-title">
      <div class="docs-recent-head">
        <h2 id="docs-start-title">{t("docs.newTitle")}</h2>
        {shown && (
          <a href={TEMPLATES_PATH} onClick={followLink}>
            {t("docs.templateGallery")}
          </a>
        )}
      </div>
      <ul class="docs-start-row">
        <li>
          <BlankCard folder={folder} />
        </li>
        {shown &&
          templates &&
          homeRow(templates).map((template) =>
            "built_in" in template ? (
              <li key={template.built_in.id}>
                <BuiltInCard template={template.built_in} folder={folder} />
              </li>
            ) : (
              <li key={template.document.id}>
                <DocumentTemplateCard document={template.document} folder={folder} />
              </li>
            ),
          )}
      </ul>
    </section>
  );
}

function BlankCard({ folder = null }: { folder?: string | null }) {
  return (
    <a class="docs-template" href={inFolder(NEW_DOCUMENT_PATH, folder)} onClick={followLink}>
      <span class="docs-blank-page" aria-hidden="true">
        <span class="docs-blank-plus" />
      </span>
      <span class="docs-template-name">{t("docs.new")}</span>
    </a>
  );
}

function BuiltInCard({ template, folder = null }: { template: BuiltInTemplate; folder?: string | null }) {
  return (
    <TemplateCard
      source={{ builtIn: template.id }}
      name={builtInName(template.id)}
      preview={builtInPreview(template.id)}
      folder={folder}
    />
  );
}

function DocumentTemplateCard({
  document,
  folder = null,
  onMenu,
}: {
  document: DocumentInfo;
  folder?: string | null;
  onMenu?: (place: MenuPlace, byKeyboard: boolean) => void;
}) {
  return (
    <TemplateCard
      source={{ document: document.id, name: templateName(document) }}
      name={templateName(document)}
      owner={document.owner}
      preview={documentPreview(document)}
      folder={folder}
      onMenu={onMenu}
    />
  );
}

/** A template as a small page with its name under it. Choosing it opens a
 * new document that starts with it. */
function TemplateCard({
  source,
  name,
  owner,
  preview,
  folder = null,
  onMenu,
}: {
  source: TemplateSource;
  name: string;
  owner?: string | null;
  preview: PreviewSource;
  /** Where the new document goes, from a folder's page. */
  folder?: string | null;
  onMenu?: (place: MenuPlace, byKeyboard: boolean) => void;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <div class="docs-template-frame">
      <a
        class="docs-template"
        href={inFolder(templateDraftPath(source), folder)}
        onClick={followLink}
        onContextMenu={
          onMenu &&
          ((event) => {
            event.preventDefault();
            onMenu({ x: event.clientX, y: event.clientY }, false);
          })
        }
      >
        <span class={failed ? "docs-template-page" : "docs-template-page has-page"} aria-hidden="true">
          {failed ? <DocIcon /> : <PagePreview source={preview} onError={() => setFailed(true)} />}
        </span>
        <span class="docs-template-name">{name}</span>
        {owner && <span class="docs-template-meta">{owner}</span>}
      </a>
      {onMenu && (
        <button
          type="button"
          class="icon-button docs-template-more"
          title={t("docs.more")}
          aria-label={t("drive.moreActions", { name })}
          aria-haspopup="menu"
          onClick={(event) => onMenu({ under: event.currentTarget }, event.detail === 0)}
        >
          <MoreIcon />
        </button>
      )}
    </div>
  );
}

/** The template gallery: the reader's own templates, ones shared with
 * them, and Docs' own by group. */
export function TemplateGallery() {
  const { templates, failed } = useTemplates();
  const [menu, setMenu] = useState<{ document: DocumentInfo; place: MenuPlace; byKeyboard: boolean } | null>(null);
  return (
    <main class="page docs-home docs-gallery">
      <div class="page-head">
        <PageTitle tab={t("docs.templateGallery")}>{t("docs.templateGallery")}</PageTitle>
      </div>
      {failed && (
        <p class="error" role="alert">
          {t("docs.templatesFailed")}
        </p>
      )}
      {templates && (
        <>
          <section class="docs-gallery-group" aria-labelledby="docs-yours">
            <h2 id="docs-yours">{t("docs.yourTemplates")}</h2>
            <p class="hint docs-gallery-hint">
              {t("docs.yourTemplatesHint")}{" "}
              {templates.folder && (
                <a href={`/drive/folder/${templates.folder}`} onClick={followLink}>
                  {t("docs.showTemplatesFolder")}
                </a>
              )}
            </p>
            <ul class="docs-start-row">
              <li>
                <BlankCard />
              </li>
              {templates.yours.map((document) => (
                <li key={document.id}>
                  <DocumentTemplateCard
                    document={document}
                    onMenu={(place, byKeyboard) => setMenu({ document, place, byKeyboard })}
                  />
                </li>
              ))}
            </ul>
          </section>
          {templates.shared.length > 0 && (
            <section class="docs-gallery-group" aria-labelledby="docs-shared-templates">
              <h2 id="docs-shared-templates">{t("docs.sharedTemplates")}</h2>
              <ul class="docs-start-row">
                {templates.shared.map((document) => (
                  <li key={document.id}>
                    <DocumentTemplateCard
                      document={document}
                      onMenu={(place, byKeyboard) => setMenu({ document, place, byKeyboard })}
                    />
                  </li>
                ))}
              </ul>
            </section>
          )}
          {GROUPS.map((group) => (
            <section key={group} class="docs-gallery-group" aria-labelledby={`docs-group-${group}`}>
              <h2 id={`docs-group-${group}`}>{t(`docs.templateGroup.${group}` as MessageKey)}</h2>
              <ul class="docs-start-row">
                {templates.built_in
                  .filter((template) => template.group === group)
                  .map((template) => (
                    <li key={template.id}>
                      <BuiltInCard template={template} />
                    </li>
                  ))}
              </ul>
            </section>
          ))}
        </>
      )}
      {!templates && !failed && <p class="loading">{t("shell.loading")}</p>}
      {menu && (
        <Menu
          label={t("drive.actionsFor", { name: templateName(menu.document) })}
          entries={[
            {
              label: t("docs.useTemplate"),
              onSelect: () => navigate(templateDraftPath({ document: menu.document.id, name: templateName(menu.document) })),
            },
            {
              label: t("docs.editTemplate"),
              onSelect: () => navigate(documentPath(menu.document.id)),
            },
          ]}
          place={menu.place}
          align="end"
          byKeyboard={menu.byKeyboard}
          onClose={() => setMenu(null)}
        />
      )}
    </main>
  );
}

/** **Save as template**: a name, then a copy in the reader's **Templates**
 * folder. `id` can still be on its way, as a draft's file is made. */
export function SaveTemplateDialog({
  id,
  name,
  onSaved,
  onClose,
}: {
  id: () => Promise<string>;
  name: string;
  onSaved: (template: DocumentInfo) => void;
  onClose: () => void;
}) {
  return (
    <NameDialog
      title={t("docs.saveTemplateTitle")}
      submit={t("docs.saveTemplate")}
      initial={name}
      onSubmit={async (chosen) => {
        const made = await saveAsTemplate(await id(), chosen);
        templatesChanged();
        onSaved(made);
      }}
      onClose={onClose}
    >
      <p class="hint">{t("docs.saveTemplateHint")}</p>
    </NameDialog>
  );
}
