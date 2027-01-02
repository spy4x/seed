import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "GroupImport.notes": {
    "other": "メモ{count}件",
  },
  "GroupImport.tags": {
    "other": "タグ{count}件",
  },
  "GroupImport.settings": "設定",
  "GroupImport.newerVersion":
    "このファイルは新しいバージョンのアプリで作られています。アプリを更新するか、同じバージョンからもう一度エクスポートしてください。",
  "GroupImport.notExport": "これはグループのエクスポートファイルではありません。",
  "GroupImport.tooLarge": "ファイルが{size} MBを超えています。",
  "GroupImport.uploading": "ファイルをアップロードしています…",
  "GroupImport.checking": "ファイルを確認しています…",
  "GroupImport.contains": "内容：{contents}。",
  "GroupImport.skipped": "このアプリではオフになっているため、インポートされません：{contents}。",
  "GroupImport.refused": "このファイルはインポートできません。何も保存されていません。",
  "GroupImport.unchecked": "ファイルを確認できませんでした。",
  "GroupImport.title": "グループをインポート",
  "GroupImport.back": "グループ一覧に戻る",
  "GroupImport.intro":
    "エクスポートファイルから新しいグループを作成します。添付ファイルは復元されません。既存のグループはそのまま残ります。",
  "GroupImport.offlineTitle": "オフラインです",
  "GroupImport.offline":
    "ファイルの確認とインポートにはインターネット接続が必要です。選んだファイルはそのまま残ります。",
  "GroupImport.file": "エクスポートファイル",
  "GroupImport.fileHint": "グループからエクスポートした.jsonファイル（{size} MBまで）。",
  "GroupImport.fileHintAnySize": "グループからエクスポートした.jsonファイル（サイズの制限なし）。",
  "GroupImport.browse": "ファイルを選択",
  "GroupImport.chooseAnother": "別のファイルを選択",
  "GroupImport.retry": "再試行",
  "GroupImport.uncertain":
    "インポートを確認できませんでした。「{name}」はすでにグループ一覧にある可能性があります。",
  "GroupImport.checkGroups": "グループを確認",
  "GroupImport.uncheckedHint": "接続を確認して、もう一度お試しください。何も保存されていません。",
  "GroupImport.more": {
    "other": "ほか{count}件",
  },
  "GroupImport.planTitle": "このファイルは新しいグループのプランには大きすぎます",
  "GroupImport.plan": {
    "other":
      "新しいグループは無料プランから始まり、メモは{count}件まで保存できます。このファイルには{notes}が含まれています。",
  },
  "GroupImport.planNotes": {
    "other":
      "新しいグループは無料プランから始まり、メモは{count}件まで保存できます。このファイルはその上限を超えています。",
  },
  "GroupImport.planMembers": {
    "other":
      "新しいグループは無料プランから始まり、メンバーは{count}人までです。このファイルはその上限を超えています。",
  },
  "GroupImport.planFiles": {
    "other":
      "新しいグループは無料プランから始まり、ファイルは{count}件までです。このファイルはその上限を超えています。",
  },
  "GroupImport.planStorage":
    "新しいグループは無料プランから始まり、添付ファイルは合計{size} MBまでです。このファイルはその上限を超えています。",
  "GroupImport.failed": "インポートが中断され、何も保存されませんでした。もう一度お試しください。",
  "GroupImport.name": "名前",
  "GroupImport.importing": "インポートしています…",
  "GroupImport.submit": "グループをインポート",
  "GroupImport.imported": "グループをインポートしました",
  "GroupImport.importedBody": "{contents}を「{name}」にインポートしました。",
  "GroupImport.nameInvalid": "グループ名は1〜100文字で入力してください。",
  "Import.title": "インポート",
  "Import.file": "ファイル",
  "Import.fileHint":
    "{types} ファイル、{size} MB・{rows} 行まで。1 行目に列名を書くこともできます。",
  "Import.optionsFirst": "先に上の項目を入力してください。",
  "Import.browse": "ファイルを選択",
  "Import.tooLarge": "{name} は {size} MB を超えています。",
  "Import.wrongType": "{name} は {types} ファイルではありません。",
  "Import.uploading": "{file} をアップロード中…",
  "Import.uploadFailed": "ファイルをアップロードできませんでした。もう一度お試しください。",
  "Import.recent": "最近のインポート",
  "Import.statusReading": "読み込み中",
  "Import.statusReady": "列の対応付け待ち",
  "Import.statusRefused": "未インポート",
  "Import.statusFailed": "失敗",
  "Import.statusNeedsInput": "入力待ち",
  "Import.statusCommitting": "インポート中",
  "Import.statusCommitted": "インポート済み",
  "Import.statusUndone": "取り消し済み",
  "Import.reading": "{file} を読み込み中…",
  "Import.readFailed": "このファイルを読み込めませんでした",
  "Import.chooseAnother": "別のファイルを選択",
  "Import.needsInput": "このファイルには追加の情報が必要です",
  "Import.needsInputNoForm":
    "このファイルはここでは読み込めません。別のファイルを選択してください。",
  "Import.readAgain": "もう一度読み込む",
  "Import.readingAgain": "もう一度読み込んでいます…",
  "Import.match": "列を対応付けてください",
  "Import.checked": {
    "other": "{count} 行のうち {valid} 行をインポートできます。",
  },
  "Import.further": "ファイルのさらに先",
  "Import.line": "行",
  "Import.emptyCell": "空",
  "Import.problem": "問題",
  "Import.more": {
    "other": "ほか{count}件",
  },
  "Import.noValid": "すべての行に問題があります。ファイルを直すか、列を変えてください。",
  "Import.allSkipped": "すべての行がスキップされるため、何もインポートされません。",
  "Import.review": "行を確認",
  "Import.reviewTable": "ファイルの行",
  "Import.toImport": {
    "other": "インポート {count} 件",
  },
  "Import.skipped": {
    "other": "スキップ {count} 件",
  },
  "Import.filter": "表示する行",
  "Import.filterAll": "すべて",
  "Import.filterToImport": "インポートする行",
  "Import.filterSkipped": "スキップ",
  "Import.reviewNone": "該当する行はありません。",
  "Import.status": "状態",
  "Import.willImport": "インポートされます",
  "Import.keep": "それでもインポート",
  "Import.keepLine": "{line} 行目をそれでもインポート",
  "Import.choiceLine": "{field}（{line} 行目）",
  "Import.showMore": {
    "other": "さらに {count} 件表示",
  },
  "Import.committing": "インポート中…",
  "Import.leave": "このページを離れても、インポートは続きます。",
  "Import.leftOut": {
    "other": "問題のある {count} 行はインポートされませんでした。",
  },
  "Import.saveFailed": "何もインポートされませんでした",
  "Import.importAnother": "別のファイルをインポート",
  "Import.undo": "インポートを取り消す",
  "Import.undoing": "取り消し中…",
  "Import.cancel": "キャンセル",
  "Import.cancelImport": "インポートを中止",
  "Import.cancelling": "中止しています…",
  "Import.cancelTitle": "このインポートを中止しますか？",
  "Import.cancelText":
    "ファイルとプレビューは削除されます。このファイルからはまだ何も保存されていません。",
  "Import.cancelKeep": "残す",
  "Import.undone": "インポートを取り消しました",
  "Import.gone": "このインポートはもうありません",
  "Import.goneText": "インポートされなかったファイルは 1 日後に削除されます。",
  "Import.keptUntil": "ファイルと選択内容は {time} まで保存されます。",
  "WaitingImport.title": "インポートが完了していません",
  "WaitingImport.text": "{file} をインポートできます。",
  "WaitingImport.open": "インポートを続ける",
  "Import.viewer":
    "{group} でのあなたの役割は閲覧者です。管理者かオーナーに編集者の役割を頼んでください。",
  "Import.offline": "オフラインです。ファイルをインポートするには接続が必要です。",
  "Import.failed": "問題が発生しました。何も変更されていません。もう一度お試しください。",
  "ImportNotes.title": "メモをインポート",
  "ImportNotes.fieldTitle": "タイトル",
  "ImportNotes.fieldBody": "本文",
  "ImportNotes.submit": {
    "other": "{count}件のメモをインポート",
  },
  "ImportNotes.committing": {
    "other": "{count}件のメモをインポート中…",
  },
  "ImportNotes.committingUncounted": "メモをインポート中…",
  "ImportNotes.committed": {
    "other": "{count}件のメモをインポートしました",
  },
  "ImportNotes.undoTitle": {
    "other": "このインポートの{count}件のメモを削除しますか？",
  },
  "ImportNotes.undoText": {
    "other":
      "削除したメモに移り、グループの誰でも {count} 日間は復元できます。インポート後に編集したメモも削除されます。",
  },
  "ImportNotes.undoConfirm": {
    "other": "{count}件のメモを削除",
  },
  "ImportNotes.undone": {
    "other": "{count}件のメモを削除したメモに移しました。",
  },
  "ImportNotes.showRemoved": "削除したメモを表示",
  "ImportNotes.goTo": "メモへ移動",
  "ImportNotes.viewerTitle": "ここではメモをインポートできません",
} satisfies Catalog
