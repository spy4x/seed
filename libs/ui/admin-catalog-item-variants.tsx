import type { JSX } from "preact"
import { useRef } from "preact/hooks"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { IconPlus, IconTrashBin } from "@spy4x/preact-icons"
import { Button } from "@spy4x/preact-ui/button"
import { Card, CardBody, CardHeader } from "@spy4x/preact-ui/card"
import { Checkbox } from "@spy4x/preact-ui/checkbox"
import { ColorField, type ColorPreset } from "@spy4x/preact-ui/color-field"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Field } from "@spy4x/preact-ui/field"
import { Rich } from "@spy4x/preact-ui/i18n"
import { Input, Textarea } from "@spy4x/preact-ui/input"
import { Stack } from "@spy4x/preact-ui/layout"
import {
  CATALOG_COLOUR_NAME_MAX_LENGTH,
  CATALOG_COLOURS_MAX,
  CATALOG_DESCRIPTION_MAX_LENGTH,
  CATALOG_DETAIL_MAX_LENGTH,
  CATALOG_HEIGHT_MAX_CM,
  CATALOG_NAME_MAX_LENGTH,
  CATALOG_SIZE_LABEL_MAX_LENGTH,
  CATALOG_SIZES_MAX,
  CATALOG_WEIGHT_MAX_KG,
  catalogCombinationKey,
  catalogLanguageName,
  catalogText,
} from "@domain/catalog"
import { catalogFieldId } from "./admin-catalog.tsx"
import type {
  AdminCatalogItemScreenProps,
  CatalogColourDraft,
  CatalogItemDraft,
  CatalogSizeDraft,
} from "./admin-catalog-item-draft.ts"
import { useAdminText } from "./i18n.ts"

/** The optional texts after the name, each with its label's key in the `admin` catalog. */
const TEXT_FIELDS = [
  {
    field: `description`,
    label: `AdminCatalogItem.description`,
    max: CATALOG_DESCRIPTION_MAX_LENGTH,
    rows: 4,
  },
  {
    field: `material`,
    label: `AdminCatalogItem.material`,
    max: CATALOG_DETAIL_MAX_LENGTH,
    rows: 1,
  },
  { field: `fit`, label: `AdminCatalogItem.fit`, max: CATALOG_DETAIL_MAX_LENGTH, rows: 1 },
  { field: `care`, label: `AdminCatalogItem.care`, max: CATALOG_DETAIL_MAX_LENGTH, rows: 1 },
] as const

/** The item's texts in one language. */
export function Texts(
  { props, language, setText }: {
    props: AdminCatalogItemScreenProps
    language: string
    setText: (field: `name` | (typeof TEXT_FIELDS)[number][`field`], text: string) => void
  },
): JSX.Element {
  const { value, errors, settings } = props
  const t = useAdminText()
  const main = language === settings.languages[0]
  return (
    <Stack>
      <Field
        id={catalogFieldId(`name:${language}`)}
        label={main ? t.t(`AdminCatalogItem.name`) : t.t(`AdminCatalogItem.nameOptional`)}
        hint={main && settings.languages.length > 1 ? t.t(`AdminCatalogItem.nameHint`) : undefined}
        error={errors[`name:${language}`]}
        required={main}
      >
        <Input
          name={`name-${language}`}
          lang={language}
          data-e2e="catalog-item-name"
          autocomplete="off"
          maxLength={CATALOG_NAME_MAX_LENGTH}
          value={value.name[language] ?? ``}
          onInput={(event) => setText(`name`, event.currentTarget.value)}
          required={main}
        />
      </Field>
      {TEXT_FIELDS.map(({ field, label, max, rows }) => (
        <Field
          key={field}
          id={catalogFieldId(`${field}:${language}`)}
          label={t.t(label)}
          error={errors[`${field}:${language}`]}
        >
          {rows === 1
            ? (
              <Input
                name={`${field}-${language}`}
                lang={language}
                data-e2e={`catalog-item-${field}`}
                maxLength={max}
                value={value[field][language] ?? ``}
                onInput={(event) => setText(field, event.currentTarget.value)}
              />
            )
            : (
              <Textarea
                name={`${field}-${language}`}
                lang={language}
                rows={rows}
                data-e2e={`catalog-item-${field}`}
                maxLength={max}
                value={value[field][language] ?? ``}
                onInput={(event) => setText(field, event.currentTarget.value)}
              />
            )}
        </Field>
      ))}
    </Stack>
  )
}

type Edit = (patch: Partial<CatalogItemDraft>) => void

/** Focuses the first field of the row just added, once it is drawn. */
function useFocusAdded(): [(id: string) => void, (element: HTMLElement | null) => void] {
  const added = useRef<string | null>(null)
  return [
    (id) => {
      added.current = id
    },
    (element) => {
      if (element && element.dataset.row === added.current) {
        added.current = null
        element.querySelector<HTMLElement>(`input`)?.focus()
      }
    },
  ]
}

export function Colours({ props, edit }: { props: AdminCatalogItemScreenProps; edit: Edit }) {
  const { value, errors, settings } = props
  const t = useAdminText()
  const [markAdded, focusAdded] = useFocusAdded()
  const languages = settings.languages
  const setColour = (id: string, patch: Partial<CatalogColourDraft>) =>
    edit({
      colours: value.colours.map((colour) => colour.id === id ? { ...colour, ...patch } : colour),
    })
  return (
    <Card>
      <CardHeader
        title={t.t(`AdminCatalogItem.colours`)}
        headingLevel={2}
        action={value.colours.length < CATALOG_COLOURS_MAX && (
          <Button
            variant="secondary"
            size="sm"
            class="min-h-11 sm:min-h-0"
            data-e2e="catalog-item-add-colour"
            onClick={() => {
              const id = uuidV7()
              markAdded(id)
              edit({ colours: [...value.colours, { id, name: {}, swatch: `#1f2937` }] })
            }}
          >
            <IconPlus class="size-4" aria-hidden="true" /> {t.t(`AdminCatalogItem.addColour`)}
          </Button>
        )}
      />
      <CardBody>
        {value.colours.length === 0
          ? <p class="text-sm text-muted">{t.t(`AdminCatalogItem.coloursEmpty`)}</p>
          : (
            <ul class="flex flex-col divide-y divide-subtle">
              {value.colours.map((colour, index) => {
                const field = `colour:${colour.id}`
                const name = catalogText(colour.name, languages)
                return (
                  <li
                    key={colour.id}
                    ref={focusAdded}
                    data-row={colour.id}
                    class="flex flex-col gap-3 py-4 first:pt-0 last:pb-0"
                    data-e2e="catalog-item-colour"
                  >
                    <div class="grid gap-3 sm:grid-cols-2">
                      {languages.map((language, at) => (
                        <Field
                          key={language}
                          id={at === 0
                            ? catalogFieldId(field)
                            : `${catalogFieldId(field)}-${language}`}
                          label={languages.length === 1
                            ? t.t(`AdminCatalogItem.colourName`)
                            : t.t(`AdminCatalogItem.colourNameIn`, {
                              language: catalogLanguageName(language),
                            })}
                          required={at === 0}
                          error={at === 0 ? errors[field] : undefined}
                        >
                          <Input
                            lang={language}
                            data-e2e="catalog-item-colour-name"
                            autocomplete="off"
                            maxLength={CATALOG_COLOUR_NAME_MAX_LENGTH}
                            value={colour.name[language] ?? ``}
                            onInput={(event) =>
                              setColour(colour.id, {
                                name: { ...colour.name, [language]: event.currentTarget.value },
                              })}
                            required={at === 0}
                          />
                        </Field>
                      ))}
                    </div>
                    <div class="flex flex-wrap items-end justify-between gap-3">
                      <ColorField
                        legend={t.t(`AdminCatalogItem.swatch`)}
                        presets={CATALOG_SWATCHES.map(({ value, key }) => ({
                          value,
                          label: t.t(key),
                        }))}
                        value={colour.swatch}
                        onChange={(swatch) => setColour(colour.id, { swatch: swatch ?? `#000000` })}
                      />
                      <Button
                        variant="ghost"
                        size="sm"
                        class="ms-auto min-h-11 sm:min-h-0"
                        data-e2e="catalog-item-remove-colour"
                        onClick={() =>
                          edit({ colours: value.colours.filter((one) => one.id !== colour.id) })}
                      >
                        <IconTrashBin class="size-4" aria-hidden="true" />
                        {` `}
                        <RemoveLabel
                          name={name}
                          fallback={t.t(`AdminCatalogItem.colourNumber`, { number: index + 1 })}
                        />
                      </Button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
      </CardBody>
    </Card>
  )
}

/** A checkbox's label as a 44px tap target on a phone, the box in its middle. */
const TAP_CLASS = `size-11 justify-center sm:size-auto`

/** A row menu's item: a 44px tap target on a phone. */
export const MENU_ITEM_CLASS = `min-h-11 sm:min-h-0`

/**
 * Garment colours a shop picks most, in one row, each with its name's key in the `admin` catalog;
 * any other comes from the picker or a hex code.
 */
const CATALOG_SWATCHES: readonly { value: ColorPreset[`value`]; key: string }[] = [
  { value: `#111827`, key: `AdminCatalogItem.swatchBlack` },
  { value: `#f9fafb`, key: `AdminCatalogItem.swatchWhite` },
  { value: `#6b7280`, key: `AdminCatalogItem.swatchGrey` },
  { value: `#1e3a5f`, key: `AdminCatalogItem.swatchNavy` },
  { value: `#d8c7a3`, key: `AdminCatalogItem.swatchBeige` },
  { value: `#7c4a2d`, key: `AdminCatalogItem.swatchBrown` },
  { value: `#b91c1c`, key: `AdminCatalogItem.swatchRed` },
  { value: `#2f5d3a`, key: `AdminCatalogItem.swatchGreen` },
]

/**
 * A row's "Remove" button text: the name the operator gave it, kept as typed, or its place in the
 * list while it has none.
 */
function RemoveLabel({ name, fallback }: { name: string; fallback: string }): JSX.Element {
  const t = useAdminText()
  // One element, so a flex button spaces it from its icon only, not inside the sentence.
  return (
    <span>
      <Rich
        parts={t.parts(`AdminCatalogItem.remove`, { name: name || fallback })}
        tags={{ name: (text) => name ? <bdi translate={false}>{text}</bdi> : text }}
      />
    </span>
  )
}

export function Sizes({ props, edit }: { props: AdminCatalogItemScreenProps; edit: Edit }) {
  const { value, errors } = props
  const t = useAdminText()
  const [markAdded, focusAdded] = useFocusAdded()
  const setSize = (id: string, patch: Partial<CatalogSizeDraft>) =>
    edit({ sizes: value.sizes.map((size) => size.id === id ? { ...size, ...patch } : size) })
  const number = (
    size: CatalogSizeDraft,
    key: keyof CatalogSizeDraft,
    label: string,
    top: number,
  ) => (
    <label class="flex flex-col gap-1 text-sm">
      <span class="text-muted">{label}</span>
      <Input
        type="number"
        inputMode="numeric"
        min={1}
        max={top}
        step={1}
        class="w-full"
        data-e2e={`catalog-item-size-${key}`}
        value={size[key]}
        onInput={(event) => setSize(size.id, { [key]: event.currentTarget.value })}
      />
    </label>
  )
  return (
    <Card>
      <CardHeader
        title={t.t(`AdminCatalogItem.sizes`)}
        headingLevel={2}
        action={value.sizes.length < CATALOG_SIZES_MAX && (
          <Button
            variant="secondary"
            size="sm"
            class="min-h-11 sm:min-h-0"
            data-e2e="catalog-item-add-size"
            onClick={() => {
              const id = uuidV7()
              markAdded(id)
              edit({
                sizes: [...value.sizes, {
                  id,
                  label: ``,
                  heightMin: ``,
                  heightMax: ``,
                  weightMin: ``,
                  weightMax: ``,
                }],
              })
            }}
          >
            <IconPlus class="size-4" aria-hidden="true" /> {t.t(`AdminCatalogItem.addSize`)}
          </Button>
        )}
      />
      <CardBody>
        <p class="mb-4 text-sm text-muted">{t.t(`AdminCatalogItem.sizesHint`)}</p>
        {value.sizes.length > 0 && (
          <ul class="flex flex-col divide-y divide-subtle">
            {value.sizes.map((size, index) => {
              const field = `size:${size.id}`
              const numbered = t.t(`AdminCatalogItem.sizeNumber`, { number: index + 1 })
              const name = size.label.trim()
              return (
                <li
                  key={size.id}
                  ref={focusAdded}
                  data-row={size.id}
                  class="flex flex-col gap-3 py-4 first:pt-0 last:pb-0"
                  data-e2e="catalog-item-size"
                >
                  <div class="flex flex-col gap-3 sm:flex-row sm:items-end">
                    <fieldset
                      class="grid flex-1 grid-cols-2 gap-3 sm:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))]"
                      aria-describedby={errors[field]
                        ? `${catalogFieldId(field)}-error`
                        : undefined}
                    >
                      <legend class="sr-only">{name || numbered}</legend>
                      <label class="col-span-2 flex flex-col gap-1 text-sm sm:col-span-1">
                        <span class="text-muted">{t.t(`AdminCatalogItem.size`)}</span>
                        <Input
                          id={catalogFieldId(field)}
                          data-e2e="catalog-item-size-label"
                          autocomplete="off"
                          maxLength={CATALOG_SIZE_LABEL_MAX_LENGTH}
                          value={size.label}
                          onInput={(event) =>
                            setSize(size.id, { label: event.currentTarget.value })}
                          required
                        />
                      </label>
                      {number(
                        size,
                        `heightMin`,
                        t.t(`AdminCatalogItem.heightFrom`),
                        CATALOG_HEIGHT_MAX_CM,
                      )}
                      {number(
                        size,
                        `heightMax`,
                        t.t(`AdminCatalogItem.heightTo`),
                        CATALOG_HEIGHT_MAX_CM,
                      )}
                      {number(
                        size,
                        `weightMin`,
                        t.t(`AdminCatalogItem.weightFrom`),
                        CATALOG_WEIGHT_MAX_KG,
                      )}
                      {number(
                        size,
                        `weightMax`,
                        t.t(`AdminCatalogItem.weightTo`),
                        CATALOG_WEIGHT_MAX_KG,
                      )}
                    </fieldset>
                    <Button
                      variant="ghost"
                      size="sm"
                      class="min-h-11 self-end sm:min-h-0"
                      data-e2e="catalog-item-remove-size"
                      onClick={() =>
                        edit({ sizes: value.sizes.filter((one) => one.id !== size.id) })}
                    >
                      <IconTrashBin class="size-4" aria-hidden="true" />
                      {` `}
                      <RemoveLabel name={name} fallback={numbered} />
                    </Button>
                  </div>
                  {errors[field] && (
                    <p id={`${catalogFieldId(field)}-error`} class="text-sm text-danger">
                      {errors[field]}
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </CardBody>
    </Card>
  )
}

/** What is in stock, colour by size: every box starts ticked, and an unticked one is sold out. */
export function Availability({ props, edit }: { props: AdminCatalogItemScreenProps; edit: Edit }) {
  const { value, settings } = props
  const t = useAdminText()
  const sold = new Set(value.soldOut)
  const colours = value.colours.length > 0 ? value.colours : [null]
  const sizes = value.sizes.length > 0 ? value.sizes : [null]
  const colourName = (colour: CatalogColourDraft | null) =>
    colour
      ? catalogText(colour.name, settings.languages) || t.t(`AdminCatalogItem.unnamedColour`)
      : t.t(`AdminCatalogItem.everyColour`)
  const sizeName = (size: CatalogSizeDraft | null) =>
    size ? size.label || t.t(`AdminCatalogItem.unnamedSize`) : t.t(`AdminCatalogItem.inStockColumn`)
  const toggle = (key: string, inStock: boolean) =>
    edit({
      soldOut: inStock ? value.soldOut.filter((one) => one !== key) : [...value.soldOut, key],
    })
  return (
    <Card>
      <CardHeader title={t.t(`AdminCatalogItem.inStock`)} headingLevel={2} />
      <CardBody>
        <p class="mb-4 text-sm text-muted">{t.t(`AdminCatalogItem.stockHint`)}</p>
        <div class="overflow-x-auto" id={catalogFieldId(`soldOut`)} tabIndex={-1}>
          <table class="text-sm" data-e2e="catalog-item-stock">
            <thead>
              <tr>
                <td />
                {sizes.map((size) => (
                  <th key={size?.id ?? `-`} scope="col" class="px-3 pb-2 text-start font-medium">
                    <bdi translate={size ? false : undefined}>{sizeName(size)}</bdi>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {colours.map((colour) => (
                <tr key={colour?.id ?? `-`}>
                  <th scope="row" class="py-2 pe-3 text-start font-medium">
                    <span class="inline-flex items-center gap-2">
                      {colour && (
                        <span
                          class="size-4 rounded-full border border-subtle"
                          style={{ background: colour.swatch }}
                          aria-hidden="true"
                        />
                      )}
                      <bdi translate={colour ? false : undefined}>{colourName(colour)}</bdi>
                    </span>
                  </th>
                  {sizes.map((size) => {
                    const key = catalogCombinationKey({
                      colourId: colour?.id ?? null,
                      sizeId: size?.id ?? null,
                    })
                    return (
                      <td key={key} class="p-0 sm:px-3 sm:py-2">
                        <Checkbox
                          labelClass={TAP_CLASS}
                          checked={!sold.has(key)}
                          aria-label={t.t(`AdminCatalogItem.inStockLabel`, {
                            colour: colourName(colour),
                            size: sizeName(size),
                          })}
                          data-e2e="catalog-item-in-stock"
                          onChange={(event) => toggle(key, event.currentTarget.checked)}
                        />
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ErrorState message={props.errors.soldOut ?? null} />
      </CardBody>
    </Card>
  )
}
