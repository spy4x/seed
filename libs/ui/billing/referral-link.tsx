/**
 * The billing tab's referral section: the owner's referral link, to share and copy.
 *
 * @module
 */
import type { ComponentProps, JSX } from "preact"
import { CopyButton } from "@spy4x/preact-ui/copy-button"
import { Field } from "@spy4x/preact-ui/field"
import { Input } from "@spy4x/preact-ui/input"
import { SettingGroup } from "@spy4x/preact-ui/setting-row"
import { useAppText } from "../shell/+lib.ts"

/** What {@link ReferralLink} takes. */
export interface ReferralLinkProps {
  /** The whole link, `<origin>/r/<code>`. */
  link: string
  /** Puts the link on the clipboard; it reports a failure by throwing or returning `false`. */
  copy: NonNullable<ComponentProps<typeof CopyButton>[`copy`]>
}

/**
 * "Invite a friend": one sentence on what a referral gives, the link in a read-only field that reads
 * left to right in every language, and a secondary Copy link button, announced politely once done.
 */
export function ReferralLink({ link, copy }: ReferralLinkProps): JSX.Element {
  const t = useAppText()
  return (
    <SettingGroup
      title={t.t(`ReferralLink.title`)}
      description={t.t(`ReferralLink.descriptionCredit`)}
      dataE2E="referral-link"
    >
      <div class="flex flex-col gap-2 sm:flex-row sm:items-end">
        <Field id="referral-link-url" label={t.t(`ReferralLink.label`)} class="min-w-0 flex-1">
          <Input
            readOnly
            dir="ltr"
            value={link}
            class="min-h-11 sm:min-h-9"
            onFocus={(event) => event.currentTarget.select()}
            data-e2e="referral-link-url"
          />
        </Field>
        <CopyButton
          textToCopy={link}
          copy={copy}
          text={t.t(`ReferralLink.copy`)}
          copyLabel={t.t(`ReferralLink.copy`)}
          copiedLabel={t.t(`ReferralLink.copied`)}
          class="min-h-11 w-full sm:min-h-9 sm:w-auto"
          data-e2e="referral-link-copy"
        />
      </div>
    </SettingGroup>
  )
}
