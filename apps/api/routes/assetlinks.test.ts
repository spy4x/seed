/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { createAssetLinksRoute } from "./assetlinks.ts"

const APP = {
  id: `com.example.app`,
  fingerprints: [
    `32:A2:FC:74:D7:31:10:58:59:E5:A8:5D:F1:6D:95:F1:02:D8:5B:22:09:9B:80:64:C5:D8:91:5C:61:DA:D1:E0`,
  ],
}

Deno.test("assetlinks.json answers the app's statement as JSON when the Android app is set", async () => {
  const response = await createAssetLinksRoute(APP).request(`/assetlinks.json`)

  expect(response.status).toBe(200)
  expect(response.headers.get(`content-type`)).toMatch(/^application\/json/)
  expect(await response.json()).toEqual([{
    relation: [
      `delegate_permission/common.get_login_creds`,
      `delegate_permission/common.handle_all_urls`,
    ],
    target: {
      namespace: `android_app`,
      package_name: `com.example.app`,
      sha256_cert_fingerprints: APP.fingerprints,
    },
  }])
})

Deno.test("assetlinks.json answers 404 when the Android app is not set", async () => {
  const response = await createAssetLinksRoute(null).request(`/assetlinks.json`)

  expect(response.status).toBe(404)
})
