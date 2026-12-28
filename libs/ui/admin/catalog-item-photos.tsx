import type { ComponentChildren, JSX } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import { IconEllipsisVertical, IconLens } from "@spy4x/preact-icons"
import { Badge } from "@spy4x/preact-ui/badge"
import { Button } from "@spy4x/preact-ui/button"
import { Card, CardBody, CardHeader } from "@spy4x/preact-ui/card"
import { ConfirmDialog } from "@spy4x/preact-ui/confirm-dialog"
import { Dropdown, DropdownItem } from "@spy4x/preact-ui/dropdown"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Field } from "@spy4x/preact-ui/field"
import { Rich } from "@spy4x/preact-ui/i18n"
import { FileInput } from "@spy4x/preact-ui/file-input"
import { Input, Select } from "@spy4x/preact-ui/input"
import { Stack } from "@spy4x/preact-ui/layout"
import { Lightbox } from "@spy4x/preact-ui/lightbox"
import { Modal } from "@spy4x/preact-ui/modal"
import { SortableList } from "@spy4x/preact-ui/sortable-list"
import {
  CATALOG_ALT_MAX_LENGTH,
  CATALOG_PHOTO_MAX_BYTES,
  CATALOG_PHOTO_TYPES,
  CATALOG_PHOTOS_MAX,
  type CatalogItem,
  catalogLanguageName,
  type CatalogPhoto,
  type CatalogText,
  catalogText,
} from "@domain/catalog"
import { ADMIN_CATALOG_PATHS, CatalogThumbnail } from "./catalog.tsx"
import type { AdminCatalogItemScreenProps, CatalogPhotoChange } from "./catalog-item-draft.ts"
import { MENU_ITEM_CLASS } from "./catalog-item-variants.tsx"
import { MENU_TRIGGER_CLASSES } from "../notes/notes-screen.tsx"
import { useAdminText } from "../shell/i18n.ts"
import { Isolated } from "@spy4x/preact-ui/bdi"

/** The cover's thumbnail ring, in the colour of its "Cover" badge, outside the picture. */
const COVER_RING =
  `ring-2 ring-[var(--color-selected,var(--color-accent-900))] ring-offset-2 ring-offset-surface`

/**
 * A thumbnail's focus ring: the library's outline for a zoomable image, drawn just inside the
 * picture's edge, in the buttons' focus colour (ink's light neutral, else the accent). It differs
 * from the cover's ring in place and colour, so in dark mode it never reads as a second cover,
 * and a focused cover shows both.
 */
const PHOTO_FOCUS_RING =
  `focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[color:var(--color-focus-ring,var(--color-ring))]`

/** What a photo not shown yet says instead of its description: a key of the `admin` catalog. */
const PHOTO_STATE_WORDS: Record<CatalogPhoto[`state`], string | null> = {
  preparing: `AdminCatalogItem.preparing`,
  ready: null,
  refused: `AdminCatalogItem.refused`,
}

/**
 * The photos of a saved item: upload, order, cover, details and removal. A shown photo opens full
 * size in the lightbox, which the arrow keys move through and Escape closes. The cover wears
 * a ring and a badge, and its thumbnail's name says it is the cover.
 */
export function Photos(props: AdminCatalogItemScreenProps & { item: CatalogItem }): JSX.Element {
  const { item, photos, settings, onUpload } = props
  const t = useAdminText()
  const languages = settings.languages
  const [editing, setEditing] = useState<CatalogPhoto | null>(null)
  const [removing, setRemoving] = useState<CatalogPhoto | null>(null)
  const full = item.photos.length + photos.uploading >= CATALOG_PHOTOS_MAX
  const name = catalogText(item.name, languages)
  const colourName = (id: string | null) => {
    const colour = item.colours.find((one) => one.id === id)
    return colour ? catalogText(colour.name, languages) : null
  }
  const photoLabel = (photo: CatalogPhoto) =>
    t.t(item.photos[0] === photo ? `AdminCatalogItem.coverLabel` : `AdminCatalogItem.photoNumber`, {
      number: item.photos.indexOf(photo) + 1,
    })
  // The lightbox follows the photo by id, so an earlier photo becoming ready never shifts what is open.
  const shown = item.photos.filter((photo) => photo.state === `ready`)
  const [viewing, setViewing] = useState<string | null>(null)
  const viewingIndex = viewing === null ? -1 : shown.findIndex((photo) => photo.id === viewing)
  const lightboxImages = shown.map((photo) => ({
    src: ADMIN_CATALOG_PATHS.full(photo.id),
    alt: catalogText(photo.alt, languages) || photoLabel(photo),
  }))
  // After "Make cover", focus follows the photo to its new place, once the new order is drawn.
  const [focusOn, setFocusOn] = useState<string | null>(null)
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!focusOn || photos.busy) return
    const at = item.photos.findIndex((photo) => photo.id === focusOn)
    if (at < 0) return setFocusOn(null)
    list.current?.querySelectorAll<HTMLElement>(`[data-e2e=catalog-item-photo-menu]`)[at]?.focus()
    setFocusOn(null)
  }, [focusOn, item.photos, photos.busy])
  return (
    <Card>
      <CardHeader
        title={t.t(`AdminCatalogItem.photos`)}
        headingLevel={2}
        action={onUpload && !full && (
          <FileInput
            id="catalog-item-photos"
            appearance="button"
            multiple
            accept={CATALOG_PHOTO_TYPES.join(`,`) + `,.heic`}
            maxSize={CATALOG_PHOTO_MAX_BYTES}
            label={t.t(`AdminCatalogItem.addPhotos`)}
            busy={photos.uploading > 0}
            busyLabel={t.t(`AdminCatalogItem.uploading`, { count: photos.uploading })}
            onFiles={onUpload}
            onReject={(refused) => onUpload(refused.map((rejection) => rejection.file))}
          />
        )}
      />
      <CardBody>
        <Stack>
          {onUpload && (
            <p class="text-sm text-muted">
              {t.t(`AdminCatalogItem.photosRule`, {
                size: CATALOG_PHOTO_MAX_BYTES / 1024 / 1024,
                count: CATALOG_PHOTOS_MAX,
              })}
            </p>
          )}
          <ErrorState message={photos.error} />
          {item.photos.length > 0 && (
            <div ref={list}>
              <SortableList
                items={item.photos}
                itemLabel={photoLabel}
                onMove={props.onPhotoMove}
                renderItem={(photo) => {
                  const words = PHOTO_STATE_WORDS[photo.state]
                  const colour = colourName(photo.colourId)
                  const cover = item.photos[0] === photo
                  const alt = catalogText(photo.alt, languages)
                  return (
                    <div class="flex items-center gap-3 py-1" data-e2e="catalog-item-photo">
                      {photo.state === `ready`
                        ? (
                          <button
                            type="button"
                            class={`relative shrink-0 cursor-zoom-in rounded-md ${PHOTO_FOCUS_RING} ${
                              cover ? COVER_RING : ``
                            }`}
                            aria-label={t.t(`AdminCatalogItem.openPhoto`, {
                              photo: photoLabel(photo),
                            })}
                            data-e2e="catalog-item-photo-open"
                            onClick={() => setViewing(photo.id)}
                          >
                            <CatalogThumbnail photoId={photo.id} size="size-16" />
                            {/* Says it opens full size where no zoom cursor shows: on a phone. */}
                            <span
                              class="absolute end-1 bottom-1 inline-flex rounded-full bg-scrim p-1 text-scrim-foreground"
                              aria-hidden="true"
                              data-e2e="catalog-item-photo-zoom"
                            >
                              <IconLens class="size-3" />
                            </span>
                          </button>
                        )
                        : (
                          <span
                            class={`shrink-0 rounded-md ${cover ? COVER_RING : ``}`}
                          >
                            <CatalogThumbnail photoId={null} size="size-16" />
                          </span>
                        )}
                      <div class="flex min-w-0 flex-1 flex-col gap-1">
                        <span class="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
                          <span>
                            {t.t(`AdminCatalogItem.photoNumber`, {
                              number: item.photos.indexOf(photo) + 1,
                            })}
                            {colour && (
                              <span class="font-normal text-muted">
                                {` · `}
                                <bdi translate={false}>{colour}</bdi>
                              </span>
                            )}
                          </span>
                          {cover && (
                            <span data-e2e="catalog-item-photo-cover-badge">
                              <Badge text={t.t(`AdminCatalogItem.cover`)} />
                            </span>
                          )}
                        </span>
                        <span
                          class={`text-sm ${
                            photo.state === `refused` ? `text-danger` : `text-muted`
                          }`}
                        >
                          {words
                            ? t.t(words)
                            : alt
                            ? <bdi translate={false}>{alt}</bdi>
                            : t.t(`AdminCatalogItem.noDescription`)}
                        </span>
                      </div>
                      <Dropdown
                        trigger={<IconEllipsisVertical class="size-5" />}
                        triggerLabel={t.t(`AdminCatalogItem.moreActionsFor`, {
                          photo: photoLabel(photo),
                        })}
                        triggerClasses={MENU_TRIGGER_CLASSES}
                        triggerDataE2E="catalog-item-photo-menu"
                      >
                        {item.photos[0] !== photo && (
                          <DropdownItem
                            class={MENU_ITEM_CLASS}
                            disabled={photos.busy}
                            dataE2E="catalog-item-photo-cover"
                            onClick={() => {
                              setFocusOn(photo.id)
                              props.onPhotoMove(item.photos.indexOf(photo), 0)
                            }}
                          >
                            <Rich
                              parts={t.parts(`AdminCatalogItem.makeCover`, {
                                photo: photoLabel(photo),
                              })}
                              tags={{ hidden: (text) => <span class="sr-only">{text}</span> }}
                            />
                          </DropdownItem>
                        )}
                        <DropdownItem
                          class={MENU_ITEM_CLASS}
                          disabled={photos.busy}
                          dataE2E="catalog-item-photo-edit"
                          onClick={() => setEditing(photo)}
                        >
                          <Rich
                            parts={t.parts(`AdminCatalogItem.describe`, {
                              photo: photoLabel(photo),
                            })}
                            tags={{ hidden: (text) => <span class="sr-only">{text}</span> }}
                          />
                        </DropdownItem>
                        <DropdownItem
                          class={MENU_ITEM_CLASS}
                          danger
                          disabled={photos.busy}
                          dataE2E="catalog-item-photo-remove"
                          onClick={() => setRemoving(photo)}
                        >
                          <Rich
                            parts={t.parts(`AdminCatalogItem.removePhotoItem`, {
                              photo: photoLabel(photo),
                            })}
                            tags={{ hidden: (text) => <span class="sr-only">{text}</span> }}
                          />
                        </DropdownItem>
                      </Dropdown>
                    </div>
                  )
                }}
              />
            </div>
          )}
          {item.photos.length === 0 && photos.uploading === 0 && (
            <p class="text-sm" data-e2e="catalog-item-no-photos">
              {t.t(`AdminCatalogItem.noPhotos`)}
            </p>
          )}
        </Stack>
      </CardBody>
      <Lightbox
        images={lightboxImages}
        index={Math.max(viewingIndex, 0)}
        open={viewingIndex >= 0}
        onClose={() => setViewing(null)}
        onIndexChange={(next) => setViewing(shown[next]?.id ?? null)}
        label={(image) => image.alt}
      />
      {editing && (
        <PhotoDialog
          photo={editing}
          item={item}
          languages={languages}
          title={
            <Isolated
              message={(name) => t.t(`AdminCatalogItem.describeTitle`, { name })}
              value={name}
            />
          }
          onClose={() => setEditing(null)}
          onSave={(change) => {
            setEditing(null)
            props.onPhotoSave(editing.id, change)
          }}
        />
      )}
      {removing && (
        <ConfirmDialog
          title={t.t(`AdminCatalogItem.removePhotoTitle`)}
          message={t.t(`AdminCatalogItem.removePhotoText`)}
          confirmLabel={t.t(`AdminCatalogItem.removePhotoConfirm`)}
          cancelLabel={t.t(`AdminCatalogItem.cancel`)}
          tone="danger"
          dataE2E="catalog-item-photo-remove-dialog"
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            setRemoving(null)
            props.onPhotoRemove(removing.id)
          }}
        />
      )}
    </Card>
  )
}

/** A photo's description in each language, and the colour it shows. */
function PhotoDialog(
  { photo, item, languages, title, onClose, onSave }: {
    photo: CatalogPhoto
    item: CatalogItem
    languages: readonly string[]
    title: ComponentChildren
    onClose: () => void
    onSave: (change: CatalogPhotoChange) => void
  },
): JSX.Element {
  const t = useAdminText()
  const [alt, setAlt] = useState<CatalogText>({ ...photo.alt })
  const [colourId, setColourId] = useState(photo.colourId ?? ``)
  function save() {
    const change: CatalogPhotoChange = {}
    if (Object.keys(alt).some((key) => alt[key] !== (photo.alt[key] ?? ``))) change.alt = alt
    if ((colourId || null) !== photo.colourId) change.colourId = colourId || null
    if (change.alt === undefined && change.colourId === undefined) return onClose()
    onSave(change)
  }
  return (
    <Modal
      open
      title={title}
      onClose={onClose}
      dataE2E="catalog-item-photo-dialog"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>{t.t(`AdminCatalogItem.cancel`)}</Button>
          <Button data-e2e="catalog-item-photo-save" onClick={save}>
            {t.t(`AdminCatalogItem.savePhoto`)}
          </Button>
        </>
      }
    >
      <Stack>
        {languages.map((language) => (
          <Field
            key={language}
            id={`catalog-photo-alt-${language}`}
            label={languages.length === 1
              ? t.t(`AdminCatalogItem.alt`)
              : t.t(`AdminCatalogItem.altIn`, { language: catalogLanguageName(language) })}
            hint={language === languages[0] ? t.t(`AdminCatalogItem.altHint`) : undefined}
          >
            <Input
              lang={language}
              data-e2e="catalog-item-photo-alt"
              maxLength={CATALOG_ALT_MAX_LENGTH}
              value={alt[language] ?? ``}
              onInput={(event) => setAlt({ ...alt, [language]: event.currentTarget.value })}
            />
          </Field>
        ))}
        {item.colours.length > 0 && (
          <Field id="catalog-photo-colour" label={t.t(`AdminCatalogItem.photoColour`)}>
            <Select
              data-e2e="catalog-item-photo-colour"
              value={colourId}
              options={[
                { value: ``, label: t.t(`AdminCatalogItem.everyColour`) },
                ...item.colours.map((colour) => ({
                  value: colour.id,
                  label: catalogText(colour.name, languages),
                })),
              ]}
              onChange={(event) =>
                setColourId(event.currentTarget.value)}
            />
          </Field>
        )}
      </Stack>
    </Modal>
  )
}
