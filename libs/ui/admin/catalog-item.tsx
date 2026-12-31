import type { JSX } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import { formatMoney } from "@spy4x/platform/universal/money-core"
import { asciiSlug } from "@spy4x/platform/universal/text"
import { IconGlobe } from "@spy4x/preact-icons"
import { Button } from "@spy4x/preact-ui/button"
import { Card, CardBody, CardHeader } from "@spy4x/preact-ui/card"
import { ConfirmDialog } from "@spy4x/preact-ui/confirm-dialog"
import { DropdownItem } from "@spy4x/preact-ui/dropdown"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Field } from "@spy4x/preact-ui/field"
import { Input, Select } from "@spy4x/preact-ui/input"
import { Stack } from "@spy4x/preact-ui/layout"
import { LoadingSkeleton } from "@spy4x/preact-ui/loading-skeleton"
import { MoneyInput } from "@spy4x/preact-ui/money-input"
import { PageAction, PageHeader } from "@spy4x/preact-ui/page-header"
import { Tabs } from "@spy4x/preact-ui/tabs"
import {
  CATALOG_PRICE_MAX,
  CATALOG_SLUG_MAX_LENGTH,
  catalogLanguageName,
  catalogText,
} from "@domain/catalog"
import {
  ADMIN_CATALOG_PATHS,
  catalogFieldId,
  CatalogReadError,
  CatalogStatusBadge,
} from "./catalog.tsx"
import type { AdminCatalogItemScreenProps, CatalogItemDraft } from "./catalog-item-draft.ts"
import { Photos } from "./catalog-item-photos.tsx"
import { ShareLinks } from "./catalog-item-share.tsx"
import { Availability, Colours, Sizes, Texts } from "./catalog-item-variants.tsx"
import { ListEmpty } from "../notes/notes-screen.tsx"
import { ScreenForm } from "../shell/progressive.tsx"
import { useAdminText } from "../shell/i18n.ts"
import { Isolated } from "@spy4x/preact-ui/bdi"

const BACK_HREF = ADMIN_CATALOG_PATHS.list

/** The fields in page order, so focus goes to the first refused one. */
function fieldOrder(draft: CatalogItemDraft, languages: readonly string[]): string[] {
  const texts = [`name`, `description`, `material`, `fit`, `care`]
  return [
    ...languages.flatMap((language) => texts.map((field) => `${field}:${language}`)),
    `slug`,
    `categoryId`,
    `price`,
    ...draft.colours.map((colour) => `colour:${colour.id}`),
    ...draft.sizes.map((size) => `size:${size.id}`),
    `soldOut`,
  ]
}

/**
 * One catalog item on a page of its own, at `/catalog/new` and `/catalog/:id`. Its texts in
 * each language the catalog keeps, one tab per language; its address, category and price; its
 * colours with swatches; its sizes, each with an optional height and weight range for the size
 * calculator; what is sold out, colour by size; and, once saved, its photos: uploaded several at
 * once, dragged into order, the first being the cover. "Save" is the form's action; "Publish"
 * sits beside it until the item is on the website, and the menu hides or deletes it, each behind a
 * confirmation. A refused field gets focus, on its language's tab.
 */
export function AdminCatalogItemScreen(props: AdminCatalogItemScreenProps): JSX.Element {
  const { item, navigate } = props
  const t = useAdminText()
  if (props.notFound || props.onRetry || (props.loading && !item)) {
    const back = { href: BACK_HREF, label: t.t(`AdminCatalogItem.back`) }
    return (
      <Stack gap="xl">
        <PageHeader back={back} navigate={navigate} title={t.t(`AdminCatalogItem.title`)} />
        {props.notFound
          ? (
            <div data-e2e="catalog-item-not-found">
              <ListEmpty
                title={t.t(`AdminCatalogItem.notFound`)}
                description={t.t(`AdminCatalogItem.notFoundText`)}
                action={
                  <Button href={BACK_HREF} navigate={navigate} variant="outline">
                    {t.t(`AdminCatalogItem.back`)}
                  </Button>
                }
              />
            </div>
          )
          : props.onRetry
          ? <CatalogReadError onRetry={props.onRetry} />
          : (
            <div role="status" aria-label={t.t(`AdminCatalogItem.loading`)}>
              <LoadingSkeleton rows={6} />
            </div>
          )}
      </Stack>
    )
  }
  return <Editor {...props} />
}

/** The language tabs' ids: this, then the language. */
const LANGUAGE_TAB = `catalog-language-`

type Asking = `publish` | `hide` | `delete` | null

function Editor(props: AdminCatalogItemScreenProps): JSX.Element {
  const { item, settings, value, errors, navigate } = props
  const t = useAdminText()
  const back = { href: BACK_HREF, label: t.t(`AdminCatalogItem.back`) }
  const languages = settings.languages
  const [language, setLanguage] = useState(languages[0])
  const [asking, setAsking] = useState<Asking>(null)
  const root = useRef<HTMLDivElement>(null)
  const edit = (patch: Partial<CatalogItemDraft>) => props.onChange({ ...value, ...patch })

  // The first refused field gets focus, on its own language's tab.
  useEffect(() => {
    const first = fieldOrder(value, languages).find((field) => errors[field])
    if (!first) return
    const [, tag] = first.split(`:`)
    if (languages.includes(tag)) setLanguage(tag)
    setTimeout(() => root.current?.querySelector<HTMLElement>(`#${catalogFieldId(first)}`)?.focus())
  }, [errors])

  const setText = (field: `name` | `description` | `material` | `fit` | `care`, text: string) => {
    const patch: Partial<CatalogItemDraft> = { [field]: { ...value[field], [language]: text } }
    if (field === `name` && language === languages[0] && !value.slugEdited) {
      patch.slug = asciiSlug(text, CATALOG_SLUG_MAX_LENGTH)
    }
    edit(patch)
  }

  const status = item?.status ?? `draft`
  const title = item ? catalogText(item.name, languages) : t.t(`AdminCatalogItem.newTitle`)
  const busy = props.saving
  const menu = item && (
    <>
      {status === `published` && (
        <DropdownItem onClick={() => setAsking(`hide`)} dataE2E="catalog-item-hide">
          {t.t(`AdminCatalogItem.hide`)}
        </DropdownItem>
      )}
      <DropdownItem danger onClick={() => setAsking(`delete`)} dataE2E="catalog-item-delete">
        {t.t(`AdminCatalogItem.delete`)}
      </DropdownItem>
    </>
  )
  const saveButton = (
    <Button
      type="submit"
      variant={status === `published` ? `primary` : `secondary`}
      class="min-h-11 flex-1 sm:min-h-9 sm:flex-none"
      busy={busy}
      busyLabel={t.t(`AdminCatalogItem.saving`)}
      hotkey="mod+s"
      data-e2e="catalog-item-save"
    >
      {item ? t.t(`AdminCatalogItem.saveChanges`) : t.t(`AdminCatalogItem.saveDraft`)}
    </Button>
  )

  return (
    <div ref={root}>
      <ScreenForm pending={busy} onSubmit={props.onSave}>
        <Stack gap="xl">
          <PageHeader
            back={back}
            navigate={navigate}
            title={title}
            titleDataE2E="catalog-item-title"
            subtitle={<CatalogStatusBadge status={status} />}
            action={item && status !== `published`
              ? (
                <PageAction
                  label={t.t(`AdminCatalogItem.publish`)}
                  Icon={IconGlobe}
                  disabled={busy}
                  onClick={() => setAsking(`publish`)}
                  dataE2E="catalog-item-publish"
                />
              )
              : undefined}
            menu={menu}
            menuDataE2E="catalog-item-menu"
          />

          <Card>
            <CardHeader title={t.t(`AdminCatalogItem.texts`)} headingLevel={2} />
            <CardBody>
              {languages.length === 1 ? <Texts {...{ props, language, setText }} /> : (
                <Tabs
                  label={t.t(`AdminCatalogItem.language`)}
                  lazy
                  active={`${LANGUAGE_TAB}${language}`}
                  onChange={(id) => setLanguage(id.slice(LANGUAGE_TAB.length))}
                  tabDataE2E="catalog-item-language"
                  tabs={languages.map((tag, index) => ({
                    id: `${LANGUAGE_TAB}${tag}`,
                    label: index === 0
                      ? t.t(`AdminCatalogItem.defaultLanguage`, {
                        language: catalogLanguageName(tag),
                      })
                      : catalogLanguageName(tag),
                    content: <Texts {...{ props, language: tag, setText }} />,
                  }))}
                />
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title={t.t(`AdminCatalogItem.priceAndPlace`)} headingLevel={2} />
            <CardBody>
              <div class="grid gap-4 sm:grid-cols-3">
                <Field
                  id={catalogFieldId(`price`)}
                  label={t.t(`AdminCatalogItem.price`, { currency: settings.currency })}
                  hint={value.price === null ? undefined : t.t(`AdminCatalogItem.priceShown`, {
                    price: formatMoney(value.price, settings.currency),
                  })}
                  error={errors.price}
                  required
                >
                  <MoneyInput
                    id={catalogFieldId(`price`)}
                    name="price"
                    currency={settings.currency}
                    value={value.price}
                    min={0}
                    max={CATALOG_PRICE_MAX}
                    onChange={(price) => edit({ price })}
                    required
                  />
                </Field>
                <Field
                  id={catalogFieldId(`categoryId`)}
                  label={t.t(`AdminCatalogItem.category`)}
                  hint={t.t(`AdminCatalogItem.categoryHint`)}
                  error={errors.categoryId}
                >
                  <Select
                    name="categoryId"
                    data-e2e="catalog-item-category"
                    value={value.categoryId}
                    options={[
                      { value: ``, label: t.t(`AdminCatalogItem.noCategory`) },
                      ...props.categories.map((category) => ({
                        value: category.id,
                        label: catalogText(category.name, languages),
                      })),
                    ]}
                    onChange={(event) => edit({ categoryId: event.currentTarget.value })}
                  />
                </Field>
                <Field
                  id={catalogFieldId(`slug`)}
                  label={t.t(`AdminCatalogItem.slug`)}
                  hint={t.t(`AdminCatalogItem.slugHint`)}
                  error={errors.slug}
                  required
                >
                  <Input
                    name="slug"
                    data-e2e="catalog-item-slug"
                    autocomplete="off"
                    maxLength={CATALOG_SLUG_MAX_LENGTH}
                    value={value.slug}
                    onInput={(event) => edit({ slug: event.currentTarget.value, slugEdited: true })}
                    required
                  />
                </Field>
              </div>
            </CardBody>
          </Card>

          <Colours {...{ props, edit }} />
          <Sizes {...{ props, edit }} />
          <Availability {...{ props, edit }} />
          {
            /* A new item gets photos once saved; with files off it never gets any, so an item without
              photos draws no Photos card that would ask for some. */
          }
          {item
            ? (props.onUpload || item.photos.length > 0) && <Photos {...props} item={item} />
            : props.onUpload && (
              <Card>
                <CardHeader title={t.t(`AdminCatalogItem.photos`)} headingLevel={2} />
                <CardBody>
                  <p class="text-sm text-muted" data-e2e="catalog-item-photos-later">
                    {t.t(`AdminCatalogItem.photosLater`)}
                  </p>
                </CardBody>
              </Card>
            )}

          {item && props.shareLinks && (
            <ShareLinks
              state={props.shareLinks}
              published={status === `published`}
              {...{ navigate }}
            />
          )}

          <ErrorState message={errors.form ?? null} />
          <div
            class="flex gap-2 sm:justify-end"
            data-e2e="catalog-item-footer"
          >
            <Button
              href={BACK_HREF}
              navigate={navigate}
              variant="ghost"
              class="min-h-11 sm:min-h-9"
            >
              {t.t(`AdminCatalogItem.cancel`)}
            </Button>
            {saveButton}
          </div>
        </Stack>
      </ScreenForm>
      {asking === `publish` && item && (
        <ConfirmDialog
          title={
            <Isolated
              message={(name) => t.t(`AdminCatalogItem.publishTitle`, { name })}
              value={title}
            />
          }
          message={value.categoryId
            ? t.t(`AdminCatalogItem.publishText`)
            : t.t(`AdminCatalogItem.publishNoCategory`)}
          confirmLabel={t.t(`AdminCatalogItem.publishConfirm`)}
          cancelLabel={t.t(`AdminCatalogItem.cancel`)}
          dataE2E="catalog-item-publish-dialog"
          onCancel={() => setAsking(null)}
          onConfirm={() => {
            setAsking(null)
            props.onPublish()
          }}
        />
      )}
      {asking === `hide` && (
        <ConfirmDialog
          title={
            <Isolated
              message={(name) => t.t(`AdminCatalogItem.hideTitle`, { name })}
              value={title}
            />
          }
          message={t.t(`AdminCatalogItem.hideText`)}
          confirmLabel={t.t(`AdminCatalogItem.hideConfirm`)}
          cancelLabel={t.t(`AdminCatalogItem.cancel`)}
          dataE2E="catalog-item-hide-dialog"
          onCancel={() => setAsking(null)}
          onConfirm={() => {
            setAsking(null)
            props.onHide()
          }}
        />
      )}
      {asking === `delete` && (
        <ConfirmDialog
          title={
            <Isolated
              message={(name) => t.t(`AdminCatalogItem.deleteTitle`, { name })}
              value={title}
            />
          }
          message={t.t(`AdminCatalogItem.deleteText`)}
          confirmLabel={t.t(`AdminCatalogItem.deleteConfirm`)}
          cancelLabel={t.t(`AdminCatalogItem.cancel`)}
          tone="danger"
          dataE2E="catalog-item-delete-dialog"
          onCancel={() => setAsking(null)}
          onConfirm={() => {
            setAsking(null)
            props.onDelete()
          }}
        />
      )}
    </div>
  )
}
