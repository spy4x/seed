import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "GroupActivity.forbidden": "アクティビティを見られるのは管理者とオーナーだけです。",
  "GroupActivity.forbiddenHint": "何が変わったか知りたいときは、管理者に聞いてください。",
  "GroupActivity.loading": "アクティビティを読み込んでいます…",
  "GroupActivity.empty": "まだ何も起きていません。",
  "GroupActivity.emptyHint": "グループ、メモ、タグの変更がここに表示されます。",
  "GroupActivity.emptyHintGroupOnly": "グループの変更がここに表示されます。",
  "GroupActivity.loadingMore": "読み込んでいます…",
  "GroupActivity.loadMore": "さらに読み込む",
  "GroupActivity.openNote": "メモを開く",
  "GroupActivity.openNoteNamed": "メモ「{title}」を開く",
  "GroupActivity.supportTeam": "サポートチーム",
  "GroupActivity.deletedUser": "削除されたユーザー",
  "GroupActivity.someone": "誰か",
  "GroupActivity.roleUnknown": "メンバー",
  "GroupActivity.created": "<who>{who}</who>がグループを作成しました",
  "GroupActivity.renamed": "<who>{who}</who>がグループ名を変更しました",
  "GroupActivity.renamedFromTo":
    "<who>{who}</who>がグループ名を「<value>{from}</value>」から「<value>{to}</value>」に変更しました",
  "GroupActivity.detailsUpdated":
    "<who>{who}</who>がグループの説明、色、または絵文字を変更しました",
  "GroupActivity.timeZoneChanged":
    "<who>{who}</who>がタイムゾーンを<value>{from}</value>から<value>{to}</value>に変更しました",
  "GroupActivity.timeZoneChangedPlain": "<who>{who}</who>がタイムゾーンを変更しました",
  "GroupActivity.deleted": "<who>{who}</who>がグループを削除しました",
  "GroupActivity.restored": "<who>{who}</who>がグループを復元しました",
  "GroupActivity.roleChanged": "<who>{who}</who>が<target>{target}</target>のロールを変更しました",
  "GroupActivity.roleChangedSomeone": "<who>{who}</who>がメンバーのロールを変更しました",
  "GroupActivity.roleChangedFromTo":
    "<who>{who}</who>が<target>{target}</target>のロールを{fromRole}から{toRole}に変更しました",
  "GroupActivity.roleChangedFromToSomeone":
    "<who>{who}</who>がメンバーのロールを{fromRole}から{toRole}に変更しました",
  "GroupActivity.memberRemoved":
    "<who>{who}</who>が<target>{target}</target>をグループから外しました",
  "GroupActivity.memberRemovedSomeone": "<who>{who}</who>がメンバーをグループから外しました",
  "GroupActivity.memberLeft": "<who>{who}</who>がグループを退出しました",
  "GroupActivity.ownershipTransferred":
    "<who>{who}</who>が<target>{target}</target>をグループのオーナーにしました",
  "GroupActivity.ownershipTransferredSomeone":
    "<who>{who}</who>がメンバーをグループのオーナーにしました",
  "GroupActivity.invited": "<who>{who}</who>が誰かをグループに招待しました",
  "GroupActivity.invitedAs": "<who>{who}</who>が誰かを{role}としてグループに招待しました",
  "GroupActivity.invitationAccepted": "<who>{who}</who>がグループに参加しました",
  "GroupActivity.invitationRevoked": "<who>{who}</who>が招待を取り消しました",
  "GroupActivity.invitationDeclined": "<who>{who}</who>が招待を辞退しました",
  "GroupActivity.dataMovedOut": {
    "other":
      "<who>{who}</who>がグループのすべてのデータ（{count}件）を<value>{group}</value>に移動しました",
  },
  "GroupActivity.dataMovedOutElsewhere": {
    "other": "<who>{who}</who>がグループのすべてのデータ（{count}件）を別のグループに移動しました",
  },
  "GroupActivity.dataMovedOutUncounted":
    "<who>{who}</who>がグループのすべてのデータ（一部の項目）を<value>{group}</value>に移動しました",
  "GroupActivity.dataMovedOutUncountedElsewhere":
    "<who>{who}</who>がグループのすべてのデータ（一部の項目）を別のグループに移動しました",
  "GroupActivity.dataMovedIn": {
    "other": "<who>{who}</who>が別のグループのすべてのデータ（{count}件）をここに移動しました",
  },
  "GroupActivity.dataMovedInUncounted":
    "<who>{who}</who>が別のグループのすべてのデータ（一部の項目）をここに移動しました",
  "GroupActivity.exported": "<who>{who}</who>がグループをファイルにエクスポートしました",
  "GroupActivity.imported": {
    "other": "<who>{who}</who>がエクスポートファイルからグループを作成しました（{count}件）",
  },
  "GroupActivity.importedUncounted":
    "<who>{who}</who>がエクスポートファイルからグループを作成しました（一部の項目）",
  "GroupActivity.noteCreated": "<who>{who}</who>がメモ「<value>{title}</value>」を追加しました",
  "GroupActivity.noteCreatedUntitled": "<who>{who}</who>がメモを追加しました",
  "GroupActivity.noteDeleted": "<who>{who}</who>がメモ「<value>{title}</value>」を削除しました",
  "GroupActivity.noteDeletedUntitled": "<who>{who}</who>がメモを削除しました",
  "GroupActivity.noteRestored": "<who>{who}</who>がメモ「<value>{title}</value>」を復元しました",
  "GroupActivity.noteRestoredUntitled": "<who>{who}</who>がメモを復元しました",
  "GroupActivity.notesMovedOut": {
    "other": "<who>{who}</who>がメモ{count}件を<value>{group}</value>に移動しました",
  },
  "GroupActivity.notesMovedOutElsewhere": {
    "other": "<who>{who}</who>がメモ{count}件を別のグループに移動しました",
  },
  "GroupActivity.notesMovedOutUncounted":
    "<who>{who}</who>がいくつかのメモを<value>{group}</value>に移動しました",
  "GroupActivity.notesMovedOutUncountedElsewhere":
    "<who>{who}</who>がいくつかのメモを別のグループに移動しました",
  "GroupActivity.notesMovedIn": {
    "other": "<who>{who}</who>が別のグループからメモ{count}件をここに移動しました",
  },
  "GroupActivity.notesMovedInUncounted":
    "<who>{who}</who>が別のグループからいくつかのメモをここに移動しました",
  "GroupActivity.fileAdded":
    "<who>{who}</who>が「<value>{title}</value>」にファイル「<value>{name}</value>」を添付しました",
  "GroupActivity.fileAddedNoNote":
    "<who>{who}</who>がファイル「<value>{name}</value>」を添付しました",
  "GroupActivity.fileAddedUnnamed":
    "<who>{who}</who>が「<value>{title}</value>」にファイルを添付しました",
  "GroupActivity.fileAddedUnnamedNoNote": "<who>{who}</who>がファイルを添付しました",
  "GroupActivity.fileRemoved":
    "<who>{who}</who>が「<value>{title}</value>」からファイル「<value>{name}</value>」を外しました",
  "GroupActivity.fileRemovedNoNote":
    "<who>{who}</who>がファイル「<value>{name}</value>」を外しました",
  "GroupActivity.fileRemovedUnnamed":
    "<who>{who}</who>が「<value>{title}</value>」からファイルを外しました",
  "GroupActivity.fileRemovedUnnamedNoNote": "<who>{who}</who>がファイルを外しました",
  "GroupActivity.tagCreated": "<who>{who}</who>がタグ「<value>{name}</value>」を追加しました",
  "GroupActivity.tagCreatedUnnamed": "<who>{who}</who>がタグを追加しました",
  "GroupActivity.tagRenamed":
    "<who>{who}</who>がタグ名を「<value>{from}</value>」から「<value>{name}</value>」に変更しました",
  "GroupActivity.tagChanged": "<who>{who}</who>がタグ「<value>{name}</value>」を変更しました",
  "GroupActivity.tagChangedUnnamed": "<who>{who}</who>がタグを変更しました",
  "GroupActivity.tagRecoloured":
    "<who>{who}</who>がタグ「<value>{name}</value>」の色を変更しました",
  "GroupActivity.tagDeleted": "<who>{who}</who>がタグ「<value>{name}</value>」を削除しました",
  "GroupActivity.tagDeletedUnnamed": "<who>{who}</who>がタグを削除しました",
  "GroupActivity.tagDeletedCarried": {
    "other":
      "<who>{who}</who>がメモ{count}件で使われていたタグ「<value>{name}</value>」を削除しました",
  },
  "GroupActivity.tagDeletedUnnamedCarried": {
    "other": "<who>{who}</who>がメモ{count}件で使われていたタグを削除しました",
  },
  "GroupActivity.unknown": "<who>{who}</who>がグループ内の何かを変更しました",
  "GroupActivity.loadFailed": "アクティビティを読み込めませんでした",
  "GroupActivity.loadMoreFailed": "これ以上アクティビティを読み込めませんでした",
  "GroupEditor.back": "グループ一覧に戻る",
  "GroupEditor.newTitle": "新しいグループ",
  "GroupEditor.title": "グループ",
  "GroupEditor.loading": "グループを読み込んでいます…",
  "GroupEditor.missing": "このグループは存在しません。",
  "GroupEditor.missingHint": "削除されたか、メンバーではない可能性があります。",
  "GroupEditor.cancelSubscriptionFirst": "先にサブスクリプションを解約してください",
  "GroupEditor.onlyGroup": "唯一のグループです",
  "GroupEditor.switch": "このグループに切り替える",
  "GroupEditor.transfer": "オーナー権限を譲渡",
  "GroupEditor.export": "JSONでエクスポート",
  "GroupEditor.exportHint": "再インポートできるのはこれだけです。添付ファイルは含まれません。",
  "GroupEditor.exportSpreadsheets": "表計算ファイルでエクスポート",
  "GroupEditor.exportSpreadsheetsHint":
    "表計算アプリや会計士向けのZIPです。添付ファイルは含まれません。",
  "GroupEditor.exporting": "準備しています…",
  "GroupEditor.offline": "オフラインです",
  "GroupEditor.moveAll": "すべてのデータを移動…",
  "GroupEditor.leave": "グループを退出",
  "GroupEditor.delete": "グループを削除",
  "GroupEditor.memberCount": {
    "other": "メンバー{count}人",
  },
  "GroupEditor.memberCountLink": {
    "other": "メンバー{count}人：「請求」タブを開く",
  },
  "GroupEditor.memberCountOfLimit": {
    "other": "メンバー{count}人中{used}人",
  },
  "GroupEditor.memberCountOfLimitLink": {
    "other": "メンバー{count}人中{used}人：「請求」タブを開く",
  },
  "GroupEditor.tabGeneral": "一般",
  "GroupEditor.tabMembers": "メンバー",
  "GroupEditor.tabBilling": "請求",
  "GroupEditor.tabActivity": "アクティビティ",
  "GroupEditor.tabsLabel": "{name}について",
  "GroupEditor.currentGroup": "現在のグループ",
  "GroupEditor.invite": "招待",
  "GroupEditor.exportRetry": "再試行",
  "GroupEditor.exportFailed":
    "ファイルを準備できませんでした。グループの内容は何も変わっていません。",
  "GroupEditor.transferTitle": "「{name}」を譲渡",
  "GroupEditor.moveAllTitle": "「{name}」のすべてのデータを移動",
  "GroupEditor.close": "閉じる",
  "GroupEditor.cancel": "キャンセル",
  "GroupEditor.leaveTitle": "「{name}」を退出しますか？",
  "GroupEditor.leaveConfirmation":
    "すべてのデバイスで、すぐにアクセスできなくなります。書いた内容はグループに残ります。戻るには、もう一度招待してもらう必要があります。",
  "GroupEditor.deleteTitle": "「{name}」を削除しますか？",
  "GroupEditor.deleteConfirmation": {
    "other":
      "グループは中身ごと、すべてのメンバーの画面からすぐに消えます。開いていたメンバーは自分の別のグループに切り替わり、グループがなくなった人には「Personal」という空のグループが新しく作られます。{count}日間は「グループ」ページから復元できます。それを過ぎると、中身ごと完全に削除されます。",
  },
  "GroupEditor.optional": "任意",
  "GroupEditor.offlineCreate":
    "今のうちに入力しておけますが、グループの作成にはインターネット接続が必要です。",
  "GroupEditor.offlineSave":
    "このデバイスに保存されたコピーを表示しています。変更を保存するにはインターネット接続が必要です。",
  "GroupEditor.name": "名前",
  "GroupEditor.description": "説明",
  "GroupEditor.descriptionCount": {
    "other": "{used} / {count}文字",
  },
  "GroupEditor.descriptionPlaceholder": "このグループは何のためのものですか？",
  "GroupEditor.emoji": "絵文字",
  "GroupEditor.emojiHint": "グループ名の前に表示されます。",
  "GroupEditor.colour": "色",
  "GroupEditor.colourHint": "グループのマークの背景に表示されます。",
  "GroupEditor.discard": "破棄",
  "GroupEditor.creating": "作成しています…",
  "GroupEditor.saving": "保存しています…",
  "GroupEditor.create": "グループを作成",
  "GroupEditor.save": "グループを保存",
  "GroupEditor.trialUsed":
    "新しいグループは無料プランから始まります。無料トライアルはすでに使用済みのため、このグループを有料プランにすると初日から料金が発生します。",
  "GroupEditor.trial": {
    "other":
      "新しいグループは無料プランから始まります。{count}日間の無料トライアルは、最初に有料プランに切り替えたグループに適用されます。",
  },
  "GroupEditor.readOnly": "このグループの詳細を変更できるのは管理者とオーナーだけです。",
  "GroupEditor.timeZoneHint": "グループ全員の日と月が、このタイムゾーンの午前0時に始まります。",
  "GroupEditor.timeZoneInvalid":
    "このタイムゾーンは使えません。リストから別のものを選んでください。",
  "GroupEditor.timeZoneChangedElsewhere":
    "編集中に、ほかの人がこれを{zone}に変更しました。自分の選択を使うには保存を、やめるには「破棄」を押してください。",
  "GroupEditor.nameRequired": "名前を入力してください。",
  "GroupEditor.nameInvalid": "改行や不可視文字を含めず、100文字以内で入力してください。",
  "GroupEditor.descriptionTooLong": {
    "other": "{count}文字以内で入力してください。",
  },
  "GroupEditor.emojiInvalid": "🏕️のような絵文字を1つだけ入力するか、空欄のままにしてください。",
  "GroupEditor.createFailed": "グループを作成できませんでした。もう一度お試しください。",
  "GroupEditor.createOffline":
    "グループの作成にはインターネット接続が必要です。オンラインに戻ってから、もう一度お試しください。",
  "GroupEditor.saveOffline":
    "グループの保存にはインターネット接続が必要です。オンラインに戻ってから、もう一度お試しください。",
  "GroupEditor.created": "グループを作成しました",
  "GroupEditor.createdBody": "「{name}」が現在のグループになりました。",
  "GroupEditor.saved": "グループを保存しました",
  "GroupEditor.savedBody": "「{name}」を保存しました。",
  "GroupEditor.savedBodyUnnamed": "グループを保存しました。",
  "GroupEditor.discardTitle": "変更を破棄しますか？",
  "GroupEditor.discardNew": "このグループはまだ作成されていません。",
  "GroupEditor.discardExisting": "「{name}」への変更はまだ保存されていません。",
  "GroupEditor.discardLeave": "変更を破棄",
  "GroupEditor.discardStay": "編集を続ける",
  "GroupEditor.discardExistingUnnamed": "このグループへの変更はまだ保存されていません。",
  "GroupInvitations.viewersOnly":
    "このグループのプランでは、招待で追加できるのは閲覧者のみです。編集者や管理者も招待するには、有料プランにアップグレードしてください。",
  "GroupInvitations.copyNow": "今すぐこのリンクをコピーしてください。二度と表示されません。",
  "GroupInvitations.copyNowMailed":
    "今すぐこのリンクをコピーしてください。二度と表示されません。メールでも送信しました。",
  "GroupInvitations.copyNowMailFailed":
    "今すぐこのリンクをコピーしてください。二度と表示されません。メールを送信できなかったため、ご自身でリンクを共有してください。",
  "GroupInvitations.copyLink": "招待リンクをコピー",
  "GroupInvitations.linkCopied": "リンクをコピーしました",
  "GroupInvitations.done": "完了",
  "GroupInvitations.formHint":
    "リンクを知っている人は誰でも、期限切れになるか使用回数に達するまで、そのロールで参加できます。保留中の招待はプランのメンバー上限に含まれませんが、承諾された招待は含まれます。",
  "GroupInvitations.role": "ロール",
  "GroupInvitations.email": "メールアドレス（任意）",
  "GroupInvitations.emailHint":
    "このメールアドレスを確認済みのアカウントだけが承諾でき、参加できるのは1人だけです。",
  "GroupInvitations.sendEmail": "このメールアドレスにリンクを送信",
  "GroupInvitations.days": "有効期限（日数）",
  "GroupInvitations.uses": "参加できる人数",
  "GroupInvitations.cancel": "キャンセル",
  "GroupInvitations.creating": "作成しています…",
  "GroupInvitations.create": "招待を作成",
  "GroupInvitations.pending": "保留中の招待",
  "GroupInvitations.anyone": "リンクを知っている全員",
  "GroupInvitations.usage": {
    "other": "{uses} / {count}回使用 · 有効期限<value>{date}</value>",
  },
  "GroupInvitations.usageBy": {
    "other": "{uses} / {count}回使用 · 有効期限<value>{date}</value> · 作成者<name>{name}</name>",
  },
  "GroupInvitations.actions": "{who}への招待の操作",
  "GroupInvitations.revoke": "取り消す",
  "GroupInvitations.revokeTitle": "この招待を取り消しますか？",
  "GroupInvitations.revokeConfirmation":
    "<value>{email}</value>宛てのリンクはすぐに使えなくなります。このリンクで参加した人はそのまま残ります。",
  "GroupInvitations.revokeConfirmationLink":
    "このリンクはすぐに使えなくなります。このリンクで参加した人はそのまま残ります。",
  "GroupInvitations.opening": "招待を開いています…",
  "GroupInvitations.unusable": "この招待は使用できません",
  "GroupInvitations.toGroups": "グループ一覧へ",
  "GroupInvitations.invitedYou": "<name>{name}</name>からグループへの招待が届いています",
  "GroupInvitations.invitedYouSomeone": "<name>誰か</name>からグループへの招待が届いています",
  "GroupInvitations.asRole": "ロール：<role>{role}</role> · 有効期限<value>{date}</value>",
  "GroupInvitations.joining": "参加しています…",
  "GroupInvitations.accept": "招待を承諾",
  "GroupInvitations.acceptShort": "承諾",
  "GroupInvitations.decline": "辞退",
  "GroupInvitations.forYou": "自分宛ての招待",
  "GroupInvitations.invitedYouAs": "<name>{name}</name>から{role}として招待されています",
  "GroupInvitations.invitedYouAsSomeone": "<name>誰か</name>から{role}として招待されています",
  "GroupInvitations.declineNamed": "{name}への招待を辞退",
  "GroupInvitations.acceptNamed": "{name}への招待を承諾",
  "GroupInvitations.verifyEmail": "メールアドレスを確認",
  "GroupInvitations.notForYou":
    "この招待は別のメールアドレス宛てに送られています。ご自身のアドレスであれば、先に<link>プロフィール</link>で確認するか、そのアドレスを使っているアカウントでログインしてください。",
  "GroupInvitations.somethingWrong": "招待の操作を完了できませんでした。もう一度お試しください。",
  "GroupInvitations.unreachable": "サーバーに接続できません。もう一度お試しください。",
  "GroupMembers.unnamed": "名前のないメンバー",
  "GroupMembers.title": "メンバー",
  "GroupMembers.titleCount": "メンバー（{total}）",
  "GroupMembers.loading": "メンバーを読み込んでいます…",
  "GroupMembers.cutOff": {
    "other": "メンバー{count}人のうち、最初の{shown}人を表示しています。",
  },
  "GroupMembers.you": "自分",
  "GroupMembers.guest": "ゲスト",
  "GroupMembers.waitingForDeletion": "削除待ち",
  "GroupMembers.lastSeen": "最終アクセス<value>{when}</value>",
  "GroupMembers.saving": "保存しています…",
  "GroupMembers.actions": "{name}の操作",
  "GroupMembers.makeViewer": "閲覧者にする",
  "GroupMembers.makeEditor": "編集者にする",
  "GroupMembers.makeAdmin": "管理者にする",
  "GroupMembers.makeOwner": "オーナーにする",
  "GroupMembers.remove": "グループから外す",
  "GroupMembers.removeTitle": "{name}を外しますか？",
  "GroupMembers.removeConfirm": "メンバーを外す",
  "GroupMembers.cancel": "キャンセル",
  "GroupMembers.removeConfirmation":
    "すべてのデバイスで、すぐにアクセスできなくなります。書いた内容はグループに残ります。これがその人の唯一のグループだった場合は、「Personal」という空のグループが新しく作られます。招待リンクがまだ手元にあれば別のアカウントから再参加できてしまうので、そのリンクも取り消してください。",
  "GroupMembers.loadFailed": "メンバーを読み込めませんでした",
  "GroupMembers.roleFailed": "ロールを変更できませんでした",
  "GroupMembers.removeFailed": "メンバーを外せませんでした",
  "GroupMembers.leaveFailed": "グループを退出できませんでした",
  "GroupMoveAll.explanation":
    "「<value>{name}</value>」のすべてのメモとタグが選んだグループに移動し、このグループのメンバーには表示されなくなります。移動先のグループのメンバーにはすぐに表示されます。各メモの編集履歴はそのまま残ります。途中で失敗した場合は、何も移動しません。",
  "GroupMoveAll.to": "移動先",
  "GroupMoveAll.cancel": "キャンセル",
  "GroupMoveAll.moving": "移動しています…",
  "GroupMoveAll.submit": "すべて移動",
  "GroupMoveAll.notes": {
    "other": "メモ{count}件",
  },
  "GroupMoveAll.tags": {
    "other": "タグ{count}件",
  },
  "GroupMoveAll.done":
    "{notes}を「<value>{from}</value>」から「<value>{to}</value>」に移動しました。削除済みのメモはこのグループに残り、グループを削除すると一緒に削除されます。",
  "GroupMoveAll.doneWithTags":
    "{notes}と{tags}を「<value>{from}</value>」から「<value>{to}</value>」に移動しました。削除済みのメモはこのグループに残り、グループを削除すると一緒に削除されます。",
  "GroupMoveAll.doneUnnamed":
    "{notes}を「<value>{from}</value>」から別のグループに移動しました。削除済みのメモはこのグループに残り、グループを削除すると一緒に削除されます。",
  "GroupMoveAll.doneWithTagsUnnamed":
    "{notes}と{tags}を「<value>{from}</value>」から別のグループに移動しました。削除済みのメモはこのグループに残り、グループを削除すると一緒に削除されます。",
  "GroupMoveAll.keep": "グループを残す",
  "GroupMoveAll.delete": "「{name}」を削除…",
  "GroupMoveAll.failed": "データを移動できませんでした",
  "GroupPicker.label": "グループ：{name}",
  "GroupPicker.choose": "グループを選択",
  "GroupPicker.tip": "{name} · {role}",
  "GroupPicker.menu": "グループを切り替え",
  "GroupPicker.all": "すべてのグループ",
  "GroupPicker.new": "新しいグループ",
  "GroupPicker.sheetHeading": "グループ",
  "GroupTransfer.explanation":
    "相手がオーナーになり、ご自身は管理者になります。グループの削除、プランの管理、再度の譲渡ができるのはオーナーだけです。アカウントを削除する前に、他の人と共有しているグループをすべて譲渡してください。",
  "GroupTransfer.subscription":
    "現在の請求期間が終了すると、あなたのサブスクリプションは終了し、新しいオーナーがプランを選びます。",
  "GroupTransfer.newOwner": "新しいオーナー",
  "GroupTransfer.typeName": "確認のため「{name}」と入力してください",
  "GroupTransfer.password": "現在のパスワード",
  "GroupTransfer.cancel": "キャンセル",
  "GroupTransfer.transferring": "譲渡しています…",
  "GroupTransfer.transfer": "オーナー権限を譲渡",
  "GroupTransfer.failed": "グループを譲渡できませんでした",
  "GroupTransfer.unreachable": "サーバーに接続できません。もう一度お試しください。",
  "GroupTransfer.tooManyAttempts": "試行回数が多すぎます。数分待ってから、もう一度お試しください。",
  "GroupTransfer.somethingWrong": "オーナー権限を譲渡できませんでした。もう一度お試しください。",
  "Groups.title": "グループ",
  "Groups.new": "新しいグループ",
  "Groups.import": "グループをインポート…",
  "Groups.loading": "グループを読み込んでいます…",
  "Groups.retry": "再試行",
  "Groups.empty": "まだグループがありません",
  "Groups.emptyHint": "グループに入れたものは、招待した人と共有されます。",
  "Groups.listLabel": "参加中のグループ",
  "Groups.deleted": "削除したグループ（{count}）",
  "Groups.deletedHint": {
    "other":
      "削除したグループは、中身ごと{count}日間復元できます。それを過ぎると完全に削除されます。",
  },
  "Groups.restorableUntil": "<value>{date}</value>まで復元可能",
  "Groups.restore": "復元",
  "Groups.restoreNamed": "{name}を復元",
  "Groups.restoring": "復元しています…",
  "Groups.onlyYou": "自分だけ",
  "Groups.members": {
    "other": "メンバー{count}人",
  },
  "Groups.current": "現在",
  "Groups.currentNamed": "{name}（現在のグループ）",
  "Groups.roleViewer": "閲覧者",
  "Groups.roleEditor": "編集者",
  "Groups.roleAdmin": "管理者",
  "Groups.roleOwner": "オーナー",
  "Groups.loadFailed": "グループを読み込めませんでした。接続を確認して、もう一度お試しください。",
  "Groups.deleteFailed": "グループを削除できませんでした",
  "Groups.restoreFailed": "グループを復元できませんでした",
  "InvitationNew.back": "メンバー一覧に戻る",
  "InvitationNew.offline":
    "招待の作成にはインターネット接続が必要です。オンラインに戻ってから、もう一度お試しください。",
  "InvitationNew.offlineTitle": "オフラインです",
  "InvitationNew.copyTitle": "招待リンクをコピーしてください",
  "InvitationNew.title": "新しい招待",
  "InvitationNew.notAllowed": "メンバーを招待できるのは管理者とオーナーだけです。",
  "InvitationNew.backToGroup": "グループに戻る",
  "InvitationNew.loading": "グループを読み込んでいます…",
  "InvitationNew.missing": "このグループは存在しません。",
  "InvitationNew.missingHint": "削除されたか、メンバーではない可能性があります。",
  "InvitationNew.backToGroups": "グループ一覧に戻る",
  "InvitationNew.leaveTitle": "コピーせずに移動しますか？",
  "InvitationNew.leaveMessage": "このリンクは二度と表示できません。",
  "InvitationNew.leave": "移動する",
  "InvitationNew.stay": "このままにする",
  "InvitationNew.discardTitle": "変更を破棄しますか？",
  "InvitationNew.discardMessage": "この招待はまだ作成されていません。",
  "InvitationNew.discardLeave": "変更を破棄",
  "InvitationNew.discardStay": "編集を続ける",
  "NoGroup.loading": "グループを読み込んでいます…",
  "NoGroup.title": "このグループは存在しません。",
  "NoGroup.back": "グループ一覧に戻る",
  "GroupSpreadsheets.readme":
    "このグループのデータを表計算ファイルにしたものです。項目の種類ごとに1つのCSVファイルがあり、文字コードはUTF-8、1行目は見出しです。日時はISO 8601形式（UTC）です。グループを別のアプリに移すには、代わりにJSONファイルをダウンロードしてください。インポートできるのはJSONファイルだけです。",
  "GroupSpreadsheets.notSpreadsheets": "表計算ファイルにないもの（JSONファイルに含まれます）：",
  "FirstGroup.name": "個人用",
} satisfies Catalog
