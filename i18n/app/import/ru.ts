import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "GroupImport.notes": {
    "one": "{count} заметка",
    "few": "{count} заметки",
    "many": "{count} заметок",
    "other": "{count} заметки",
  },
  "GroupImport.tags": {
    "one": "{count} метка",
    "few": "{count} метки",
    "many": "{count} меток",
    "other": "{count} метки",
  },
  "GroupImport.settings": "настройки",
  "GroupImport.newerVersion":
    "Файл сделан в более новой версии приложения. Обновите приложение или сделайте экспорт в подходящей версии.",
  "GroupImport.notExport": "Это не файл экспорта группы.",
  "GroupImport.tooLarge": "Файл больше {size} МБ.",
  "GroupImport.uploading": "Загружаем файл…",
  "GroupImport.checking": "Проверяем файл…",
  "GroupImport.contains": "Внутри: {contents}.",
  "GroupImport.skipped":
    "Не будет импортировано, потому что в этом приложении это выключено: {contents}.",
  "GroupImport.refused": "Этот файл нельзя импортировать. Ничего не сохранено.",
  "GroupImport.unchecked": "Не удалось проверить файл.",
  "GroupImport.title": "Импорт группы",
  "GroupImport.back": "К группам",
  "GroupImport.intro":
    "Создайте новую группу из файла экспорта. Прикреплённые файлы не восстановятся. Существующие группы останутся без изменений.",
  "GroupImport.offlineTitle": "Нет сети",
  "GroupImport.offline":
    "Чтобы проверить и импортировать файл, нужен интернет. Выбранный файл никуда не денется.",
  "GroupImport.file": "Файл экспорта",
  "GroupImport.fileHint": "Файл .json, выгруженный из группы, до {size} МБ.",
  "GroupImport.fileHintAnySize": "Файл .json, выгруженный из группы, любого размера.",
  "GroupImport.browse": "Выбрать файл",
  "GroupImport.chooseAnother": "Выбрать другой файл",
  "GroupImport.retry": "Повторить",
  "GroupImport.uncertain":
    "Не удалось подтвердить импорт. Возможно, «{name}» уже есть в ваших группах.",
  "GroupImport.checkGroups": "Проверить группы",
  "GroupImport.uncheckedHint":
    "Проверьте подключение к интернету и попробуйте ещё раз. Ничего не сохранено.",
  "GroupImport.more": {
    "one": "и ещё {count}",
    "few": "и ещё {count}",
    "many": "и ещё {count}",
    "other": "и ещё {count}",
  },
  "GroupImport.planTitle": "Файл не помещается в тариф новой группы",
  "GroupImport.plan": {
    "one":
      "Новая группа начинает с бесплатного тарифа, а в нём не больше {count} заметки. В файле — {notes}.",
    "few":
      "Новая группа начинает с бесплатного тарифа, а в нём не больше {count} заметок. В файле — {notes}.",
    "many":
      "Новая группа начинает с бесплатного тарифа, а в нём не больше {count} заметок. В файле — {notes}.",
    "other":
      "Новая группа начинает с бесплатного тарифа, а в нём не больше {count} заметки. В файле — {notes}.",
  },
  "GroupImport.planNotes": {
    "one":
      "Новая группа начинает с бесплатного тарифа, а в нём не больше {count} заметки. В файле — больше.",
    "few":
      "Новая группа начинает с бесплатного тарифа, а в нём не больше {count} заметок. В файле — больше.",
    "many":
      "Новая группа начинает с бесплатного тарифа, а в нём не больше {count} заметок. В файле — больше.",
    "other":
      "Новая группа начинает с бесплатного тарифа, а в нём не больше {count} заметки. В файле — больше.",
  },
  "GroupImport.planMembers": {
    "one":
      "Новая группа начинает с бесплатного тарифа, а в нём не больше {count} участника. В файле — больше.",
    "few":
      "Новая группа начинает с бесплатного тарифа, а в нём не больше {count} участников. В файле — больше.",
    "many":
      "Новая группа начинает с бесплатного тарифа, а в нём не больше {count} участников. В файле — больше.",
    "other":
      "Новая группа начинает с бесплатного тарифа, а в нём не больше {count} участника. В файле — больше.",
  },
  "GroupImport.planFiles": {
    "one":
      "Новая группа начинает с бесплатного тарифа, а в нём не больше {count} файла. В файле — больше.",
    "few":
      "Новая группа начинает с бесплатного тарифа, а в нём не больше {count} файлов. В файле — больше.",
    "many":
      "Новая группа начинает с бесплатного тарифа, а в нём не больше {count} файлов. В файле — больше.",
    "other":
      "Новая группа начинает с бесплатного тарифа, а в нём не больше {count} файла. В файле — больше.",
  },
  "GroupImport.planStorage":
    "Новая группа начинает с бесплатного тарифа, а в нём не больше {size} МБ файлов. В файле — больше.",
  "GroupImport.failed": "Импорт прервался, ничего не сохранено. Попробуйте ещё раз.",
  "GroupImport.name": "Название",
  "GroupImport.importing": "Импортируем…",
  "GroupImport.submit": "Импортировать",
  "GroupImport.imported": "Группа импортирована",
  "GroupImport.importedBody": "В группу «{name}» импортировано: {contents}.",
  "GroupImport.nameInvalid": "Название группы — от 1 до 100 символов.",
  "Import.title": "Импорт",
  "Import.file": "Файл",
  "Import.fileHint":
    "Файл {types}, до {size} МБ и {rows} строк. В первой строке могут быть названия столбцов.",
  "Import.optionsFirst": "Сначала заполните поля выше.",
  "Import.browse": "Выбрать файл",
  "Import.tooLarge": "{name} больше {size} МБ.",
  "Import.wrongType": "{name} — не файл {types}.",
  "Import.uploading": "Загружаем {file}…",
  "Import.uploadFailed": "Не удалось загрузить файл. Попробуйте ещё раз.",
  "Import.recent": "Ваши недавние импорты",
  "Import.statusReading": "Читаем",
  "Import.statusReady": "Нужно сопоставить столбцы",
  "Import.statusRefused": "Ещё не импортировано",
  "Import.statusFailed": "Ошибка",
  "Import.statusNeedsInput": "Ждёт вашего ответа",
  "Import.statusCommitting": "Импортируем",
  "Import.statusCommitted": "Импортировано",
  "Import.statusUndone": "Отменено",
  "Import.reading": "Читаем {file}…",
  "Import.readFailed": "Не удалось прочитать этот файл",
  "Import.chooseAnother": "Выбрать другой файл",
  "Import.needsInput": "Этому файлу нужно кое-что от вас",
  "Import.needsInputNoForm": "Этот файл здесь прочитать не получится. Выберите другой файл.",
  "Import.readAgain": "Прочитать снова",
  "Import.readingAgain": "Читаем снова…",
  "Import.match": "Сопоставьте столбцы",
  "Import.checked": {
    "one": "Можно импортировать {valid} из {count} строки.",
    "few": "Можно импортировать {valid} из {count} строк.",
    "many": "Можно импортировать {valid} из {count} строк.",
    "other": "Можно импортировать {valid} из {count} строки.",
  },
  "Import.further": "Дальше в файле",
  "Import.line": "Строка",
  "Import.emptyCell": "Пусто",
  "Import.problem": "Проблема",
  "Import.more": {
    "one": "и ещё {count}",
    "few": "и ещё {count}",
    "many": "и ещё {count}",
    "other": "и ещё {count}",
  },
  "Import.noValid": "В каждой строке есть проблема. Исправьте файл или измените столбцы.",
  "Import.allSkipped": "Все строки пропускаются, поэтому ничего не будет импортировано.",
  "Import.review": "Проверьте строки",
  "Import.reviewTable": "Строки файла",
  "Import.toImport": {
    "one": "{count} к импорту",
    "few": "{count} к импорту",
    "many": "{count} к импорту",
    "other": "{count} к импорту",
  },
  "Import.skipped": {
    "one": "{count} пропущена",
    "few": "{count} пропущены",
    "many": "{count} пропущено",
    "other": "{count} пропущено",
  },
  "Import.filter": "Какие строки",
  "Import.filterAll": "Все",
  "Import.filterToImport": "К импорту",
  "Import.filterSkipped": "Пропущенные",
  "Import.reviewNone": "Здесь нет строк.",
  "Import.status": "Статус",
  "Import.willImport": "Будет импортирована",
  "Import.keep": "Всё равно импортировать",
  "Import.keepLine": "Всё равно импортировать, строка {line}",
  "Import.choiceLine": "{field}, строка {line}",
  "Import.showMore": {
    "one": "Показать ещё {count}",
    "few": "Показать ещё {count}",
    "many": "Показать ещё {count}",
    "other": "Показать ещё {count}",
  },
  "Import.committing": "Импортируем…",
  "Import.leave": "Можно уйти с этой страницы. Импорт продолжится.",
  "Import.leftOut": {
    "one": "{count} строка пропущена из-за проблемы.",
    "few": "{count} строки пропущены из-за проблем.",
    "many": "{count} строк пропущено из-за проблем.",
    "other": "{count} строки пропущено из-за проблем.",
  },
  "Import.saveFailed": "Ничего не импортировано",
  "Import.importAnother": "Импортировать другой файл",
  "Import.undo": "Отменить импорт",
  "Import.undoing": "Отменяем…",
  "Import.cancel": "Отмена",
  "Import.cancelImport": "Отказаться от импорта",
  "Import.cancelling": "Отказываемся…",
  "Import.cancelTitle": "Отказаться от этого импорта?",
  "Import.cancelText": "Файл и его предпросмотр будут удалены. Из него ничего не сохранено.",
  "Import.cancelKeep": "Оставить",
  "Import.undone": "Импорт отменён",
  "Import.gone": "Этого импорта больше нет",
  "Import.goneText": "Файл, который так и не импортировали, удаляется через сутки.",
  "Import.keptUntil": "Файл и ваш выбор сохранятся до {time}.",
  "WaitingImport.title": "Ваш импорт ждёт",
  "WaitingImport.text": "Файл {file} готов к импорту.",
  "WaitingImport.open": "Продолжить импорт",
  "Import.viewer":
    "В группе «{group}» у вас роль читателя. Попросите администратора или владельца дать вам роль редактора.",
  "Import.offline": "Нет сети. Чтобы импортировать файл, нужно подключение.",
  "Import.failed": "Что-то пошло не так, ничего не изменилось. Попробуйте ещё раз.",
  "ImportNotes.title": "Импорт заметок",
  "ImportNotes.fieldTitle": "Заголовок",
  "ImportNotes.fieldBody": "Текст",
  "ImportNotes.submit": {
    "one": "Импортировать {count} заметку",
    "few": "Импортировать {count} заметки",
    "many": "Импортировать {count} заметок",
    "other": "Импортировать {count} заметки",
  },
  "ImportNotes.committing": {
    "one": "Импортируем {count} заметку…",
    "few": "Импортируем {count} заметки…",
    "many": "Импортируем {count} заметок…",
    "other": "Импортируем {count} заметки…",
  },
  "ImportNotes.committingUncounted": "Импортируем заметки…",
  "ImportNotes.committed": {
    "one": "Импортирована {count} заметка",
    "few": "Импортировано {count} заметки",
    "many": "Импортировано {count} заметок",
    "other": "Импортировано {count} заметки",
  },
  "ImportNotes.undoTitle": {
    "one": "Удалить {count} заметку из этого импорта?",
    "few": "Удалить {count} заметки из этого импорта?",
    "many": "Удалить {count} заметок из этого импорта?",
    "other": "Удалить {count} заметки из этого импорта?",
  },
  "ImportNotes.undoText": {
    "one":
      "Они попадут в удалённые заметки, где любой в группе сможет восстановить их в течение {count} дня. Заметки, которые вы изменили после импорта, тоже удалятся.",
    "few":
      "Они попадут в удалённые заметки, где любой в группе сможет восстановить их в течение {count} дней. Заметки, которые вы изменили после импорта, тоже удалятся.",
    "many":
      "Они попадут в удалённые заметки, где любой в группе сможет восстановить их в течение {count} дней. Заметки, которые вы изменили после импорта, тоже удалятся.",
    "other":
      "Они попадут в удалённые заметки, где любой в группе сможет восстановить их в течение {count} дня. Заметки, которые вы изменили после импорта, тоже удалятся.",
  },
  "ImportNotes.undoConfirm": {
    "one": "Удалить {count} заметку",
    "few": "Удалить {count} заметки",
    "many": "Удалить {count} заметок",
    "other": "Удалить {count} заметки",
  },
  "ImportNotes.undone": {
    "one": "{count} заметка перемещена в удалённые.",
    "few": "{count} заметки перемещены в удалённые.",
    "many": "{count} заметок перемещено в удалённые.",
    "other": "{count} заметки перемещено в удалённые.",
  },
  "ImportNotes.showRemoved": "Показать удалённые заметки",
  "ImportNotes.goTo": "К заметкам",
  "ImportNotes.viewerTitle": "Здесь вы не можете импортировать заметки",
} satisfies Catalog
