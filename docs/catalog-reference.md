# The catalog reference

This page lists the catalog's admin API, to look up. What the catalog is and how to set it up is in
[The catalog](catalog.md).

Every path below follows `/api/admin`. The routes are for operators only, and every write is
audited. A write names the item, category or source by its UUID version 7 and, for a
change, sends the `version` it read: a stale one answers 409 with the current version. The code is
`apps/api/routes/admin/catalog.ts`.

## Whole catalog and items

| Route                            | What it does                                                                          |
| -------------------------------- | ------------------------------------------------------------------------------------- |
| `GET /catalog`                   | The settings, whether tracking and posts are on, and every category, source and item. |
| `GET /catalog/items/:id`         | One item and its tracking links.                                                      |
| `POST /catalog/items`            | Creates an item (201).                                                                |
| `POST /catalog/items/:id`        | Changes an item's fields.                                                             |
| `POST /catalog/items/:id/status` | Sets an item's status.                                                                |
| `POST /catalog/items/:id/delete` | Deletes an item.                                                                      |
| `POST /catalog/items/:id/links`  | Makes the item's tracking link for a source; 409 `TRACKING_OFF` without `MPA_DOMAIN`. |
| `POST /catalog/items/:id/posts`  | Writes a post text for a source; 409 `AI_OFF` without `CATALOG_AI_API_KEY`.           |

## Photos

| Route                                            | What it does                                                         |
| ------------------------------------------------ | -------------------------------------------------------------------- |
| `POST /catalog/items/:id/photos?id=<UUID>`       | Adds a photo: the image bytes as the body (201).                     |
| `POST /catalog/items/:id/photos/order`           | Sets the order of the item's photos.                                 |
| `POST /catalog/items/:id/photos/:photoId`        | Changes a photo's alt text, colour or both.                          |
| `POST /catalog/items/:id/photos/:photoId/delete` | Removes a photo.                                                     |
| `GET /catalog/photos/:photoId/:size`             | A photo's bytes, `size` being `thumbnail` or `full`; 404 until made. |

Send only the fields you want to change. Use `colourId` with a colour UUID or `null` to remove
the colour. Use `alt` with a map of language codes to descriptions (up to 300 characters each)
or `{}` to clear all descriptions. An empty request object or an unknown field returns 400.

## Categories and sources

| Route                                 | What it does                      |
| ------------------------------------- | --------------------------------- |
| `POST /catalog/categories`            | Creates a category (201).         |
| `POST /catalog/categories/order`      | Sets the order of the categories. |
| `POST /catalog/categories/:id`        | Changes a category.               |
| `POST /catalog/categories/:id/delete` | Deletes an empty category.        |
| `POST /catalog/sources`               | Creates a link source (201).      |
| `POST /catalog/sources/order`         | Sets the order of the sources.    |
| `POST /catalog/sources/:id`           | Changes a source.                 |
| `POST /catalog/sources/:id/delete`    | Deletes a source.                 |

## Next

- [The catalog](catalog.md): items, photos, tracking links and posts.
- [API errors](api-errors.md): the body of every failed answer.
