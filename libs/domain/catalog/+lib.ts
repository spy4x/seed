/**
 * The catalog: categories and items with colours, sizes and photos, which an operator edits
 * in the admin app and the public website shows. A shop, a menu, a rental list or a portfolio
 * starts from it. Every text a visitor reads is kept per language of the catalog; the price is a
 * whole number of the smallest unit of the one currency the catalog is set to. `docs/catalog.md`
 * walks through it; the SQL is `libs/server/catalog/`.
 *
 * @module
 */

export * from "./shapes.ts"
export * from "./schemas.ts"
export * from "./validation.ts"
