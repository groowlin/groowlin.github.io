# Патчноут — 11 декабря 2026

## Включение игр в публикации и единая версия Node.js

- GitHub Pages теперь собирается с `ENABLE_GAMES=true`, как локальная среда. Игровой режим доступен через маскота на главной только на desktop; активна Pixel Perfect, CEO Simulator остаётся отключённым. Закомментированные элементы главной не восстановлены.
- Добавлен единый источник версии Node.js `.node-version` с `24.14.1`, совпадающей с установленной локально. Workflow публикации, валидации контента и аналитики используют этот файл; его изменение запускает workflow валидации контента.
- Синхронизированы `.env.example`, README, дизайн-система, профильные спецификации и оба структурных JSON. При отсутствии `ENABLE_GAMES` fallback в `lib/features.ts` остаётся `false`; смена флага требует пересборки статики.
- Проверки: `pnpm typecheck`, 7 тестов `node --test tests/content-validation.test.mjs` и `pnpm build` с `ENABLE_GAMES=true` прошли. `pnpm content:validate` завершилась с 0 ошибками и 15 предупреждениями о возможных неиспользуемых медиа. В экспортированном HTML главной присутствуют игровой контейнер и bootstrap; в статике нет каталогов `admin`, `api`, `preview`. Визуальные проверки не запускались. ESLint не запускался: изменены конфигурация CI и документация, исходники приложения не менялись.

## Исправление сборки после публикации

- Исправлена ошибка TypeScript в `components/games/DeferredGameModeShell.tsx`: fallback-каркас `GameFrame` после скрытия отладочной кнопки содержал только JSX-комментарий и не получал обязательный `children`. Добавлен явный `{null}` без изменения интерфейса и контракта `GameFrame`.
- После исправления успешно выполнены `pnpm typecheck` и `pnpm build`; статическая генерация завершилась для всех 15 страниц. Визуальные проверки не запускались.
- Перечень файлов и ограничения ниже относятся к исходному пакету до этого исправления.

## Исходный пакет изменений

Обновление навигации, главной, чтения кейсов, галерей и игрового режима портфолио.

Документ описывает совокупный пакет изменений относительно текущего `HEAD` на момент подготовки. В пакет входят все изменённые, новые и удалённые файлы, включая этот патчноут: **129 файлов — 80 изменённых, 40 новых, 9 удалённых**. Это описание подготовленных изменений, а не подтверждение состоявшегося деплоя.

## 1. Верхняя навигация и закрепляемый тулбар

- Верхняя карточка разделена на круглые элементы управления и отдельный блок имени и роли.
- На страницах кейсов добавлена группа «Назад → Галерея → Профиль».
- Добавлено закрепление тулбара при прокрутке на desktop: перемещение по дуге, раскрытие и сворачивание кнопок.
- Переработаны переходы между главной, кейсами и About, включая прерывание текущих анимаций, изменение размеров окна и reduced motion.
- Переход из кейса в About сохраняет исходный кейс для кнопки «Назад».
- Добавлены общие компоненты `RoundButton` и `RoundLink`: hover, деформация при нажатии и клавиатурный фокус. Деформация поверхности компенсируется для содержимого.
- Переработан hover аватара с иконками; прежнее движение карточки вслед за указателем удалено.
- Начальное появление верхних кнопок использует opacity и blur без масштабирования.
- Обновлены аватар и набор SVG-иконок навигации.

## 2. История переходов и восстановление прокрутки

- Внутренние ссылки подключены к общему lifecycle переходов с выходной анимацией контента.
- Обычные внутренние переходы открывают страницу сверху.
- Кнопка «Назад» использует native history, когда предыдущая соседняя страница известна; иначе выполняется обычный переход.
- Поддержана последовательность возвратов между кейсами, в том числе после перехода через «Читать ещё».
- Для браузерных Back/Forward, reload и BFCache выделено появление тулбара через opacity/blur с немедленным выставлением геометрии.
- Для расчёта движения сохраняются сведения о соседних переходах и прокрутке; восстановление прокрутки при native Back остаётся за браузером и роутером.
- При начале перехода отключаются hover-превью и переключение вкладок главной.
- Собственное document scroll restoration ограничено reload; остальные входы переданы существующему механизму браузера и роутера.

## 3. Единая страница короткого и полного кейса

- Короткий обзор показывается перед полным рассказом на одной странице.
- Между частями добавлен разделитель «Подробный кейс». Без короткого обзора разделитель не выводится.
- Переключатель краткого режима временно закомментирован и не монтируется.
- Добавлен стандартный формат короткого обзора «Контекст → Мой вклад → Результат», сохранена совместимость прежних форматов.
- Метрики вынесены в шапку кейса. При hover или клавиатурном фокусе показывается английская расшифровка.
- Наборы метрик вынесены в общий источник для главной, шапки кейса и следующей работы.
- Оглавление адаптировано под объединённое чтение: название кейса, «Подробный кейс», затем заголовки полного рассказа.
- Обновлены положение оглавления, оформление его превью и последовательное появление маркеров.
- Переработана кнопка наверх: положение, компактный вид, hover и нажатие.

## 4. Обзор картинок и лайтбокс

- Добавлена отдельная галерея «Картинки», открываемая из тулбара кейса.
- В обзор собираются медиа явно обозначенных MDX-галерей полного рассказа; при пустом списке кнопка галереи отсутствует.
- Добавлены сетка превью, обозначение видео, открытие полноэкранного просмотра и переход к контексту изображения в статье.
- Короткая и полная части используют общий порядок перелистывания, сохраняя отдельные группы миниатюр.
- Добавлены подписи «Быстрый обзор» и «Подробный кейс». На About эти подписи не выводятся.
- Для контекстной карточки добавлен однократный анимационный онбординг в пределах сессии; отмена до запуска не считается показом.
- Обновлены блокировка прокрутки, удержание и восстановление фокуса, обработка Escape и закрытия при движении страницы.
- Порог принудительного растворения закрываемого медиа сокращён с 4 до 1 секунды.

## 5. Главная и следующий кейс

- В модель кейса добавлены необязательные `homeDisplay` и `previewTitle`; обновлены типы, Zod-схема и загрузчик.
- В списке главной поддержаны отдельное название работы, продукт и основная метрика.
- Hover-превью дополнено заголовком, описанием и чипами метрик.
- Для вертикальных изображений текст располагается справа; для горизонтальных и квадратных — снизу.
- Обновлены измерение и центрирование композиции, отступы и появление подписи.
- Превью Familia и Звука заменены на вертикальные.
- В конце кейсов добавлен блок «Читать ещё» с изображением, описанием и метриками.
- Следующий кейс выбирается по порядку опубликованных работ на главной, с циклическим переходом от последнего к первому. Игры, запланированные работы и повторы исключаются.

## 6. Тексты кейсов и метрики

- Обновлены короткие обзоры Medicine, Familia, Golden Apple, Portfolio, VK и Звука.
- У Medicine, Familia, Golden Apple, Portfolio и Звука обновлены названия и/или подзаголовки, данные главной и тексты hover-превью.
- Переписаны финальные результаты Medicine, Familia, Golden Apple, Portfolio и Звука.
- В ряде текстов цели и ожидаемый эффект заменены утверждениями о достигнутом результате. Патчноут фиксирует редактуру, а не независимо подтверждённые измерения.
- Familia: добавлена CR в программу лояльности, сохранена RR D30; уточнены границы оценки при отсутствии данных об офлайн-покупках.
- Golden Apple: RR D7 заменена на RR D30; CR раскрывает конверсии в корзину и покупку.
- Звук: к RR D7 и NU добавлена CR; расширено описание результатов, включая LTV.
- Medicine: уточнены результаты по CR, CSAT, AOV и связь с ценностью клиента.
- VK: короткий обзор переведён на формат контекста, личного вклада и результата по времени поиска раздела.
- Portfolio: уточнены ER, FA и CD, диагностический смысл FA и ограничения интерпретации глубины просмотра.
- В аналитической спецификации Deep Scroll Rate ограничен визитами с подтверждённым открытием полной версии. Если такую когорту нельзя выделить, показатель не вычисляется. Runtime-события аналитики этой правкой не изменены.

## 7. About, 404 и медиа

- Переписан текст About.
- Контакты убраны из MDX и вынесены в общий тулбар About и 404: Telegram, Email, GitHub.
- Контактные ссылки используют общие компоненты и открываются в новом контексте с `noopener noreferrer`.
- Заголовок 404 сокращён до «404», подзаголовок — «Страница не найдена».
- Убраны принудительный мобильный перенос заголовка 404 и автоматическое добавление контактов из About.
- Фото About №1, №2 и №6 заменены с PNG на WebP, включая base, retina и full-версии; девять прежних PNG удалены.
- Добавлено чтение intrinsic-размеров WebP в контентном загрузчике для форматов VP8, VP8L и VP8X.

## 8. Доступный игровой режим

- В игровом режиме оставлен Pixel Perfect. Запуск CEO Simulator закомментирован; исходники сохранены.
- Сохранённое состояние `characters` переключается на `pixel-perfect`.
- Финальная кнопка «Далее» заменена на «Попробовать ещё раз».
- Повтор использует restart-crossfade, очищает прогресс, возвращает непосредственно в игру без intro и восстанавливает фокус на перетаскиваемом элементе.
- Скрыта кнопка «Тест победы» в runtime и SSR-каркасе.
- Закрытый маскот уменьшен примерно до 97 × 56 px; внутри игрового режима сохранён размер 125 × 72 px.

## 9. CEO Simulator — сохранённая отключённая реализация

Следующие изменения включены в исходники, но запуск игры из текущего игрового режима отключён.

### Обучение и финал

- Шесть учебных заданий заменены четырьмя: сбор команды, тестирование MVP, внедрение AI и возврат вытолкнутого сотрудника.
- Добавлены рекомендуемые составы отделов.
- Первые три этапа требуют удерживать три High-показателя одну секунду; четвёртый завершается после возврата сотрудника.
- Добавлено состояние `FINAL_INTRO`: время, физика и взаимодействие остановлены до явного запуска финала.
- При старте финала добавляются три сотрудника: всего 9 людей и 2 робота.
- Финал длится 30 секунд; требования сменяются каждые 10 секунд:

| Интервал | Требования |
| --- | --- |
| 0–10 секунд | Бюджет ≥80, качество ≥35 |
| 10–20 секунд | Качество ≥85, скорость ≥55 |
| 20–30 секунд | Скорость ≥90, качество ≥70, бюджет ≥70 |

- Финальная стоимость человека снижена с обычных 13 до 5; эффективный AI стоит 2, ускорение составляет 12/24 вместо обычных 20/40.
- До четвёртого учебного этапа выталкивания отключены; на четвёртом первый доступный робот начинает замах сразу.
- В финале первые атаки разнесены, повторный интервал сокращён с учебных 6 до 4 секунд. Совпадающие атаки ожидают завершения активного цикла.
- Удалены прежние отдельные кризисы и расчёт дохода.
- Итоговый отчёт показывает долю времени выполнения условий, выталкивания и возвраты сотрудников; изменена логика вердикта о пользе AI.

### Интерфейс и тестовые сценарии

- Интерфейс переработан в стиле офисной консоли: панели, числовые табло, индикаторы, пиктограммы и оранжевые кнопки.
- Добавлены счётчики фактического и рекомендуемого состава отделов, показатели AI и раскрываемые пояснения заданий.
- Добавлены инструктаж финала, прокручиваемая панель результатов, управление фокусом и доступностью скрытых панелей.
- Добавлены адаптации под узкое поле и небольшую высоту viewport, обработка reduced motion.
- Подключён локальный Roboto Condensed с лицензией OFL.
- Существующие тесты переписаны под новое обучение, инструктаж, баланс, интервалы атак, смену условий и завершение финала.

## 10. Изоляция демонстрации, дизайн-система и инфраструктура

- `PortfolioMotionDemo` переведено на собственные копии компонентов, стилей, типов, токенов и Inter, чтобы изменения основного UI не меняли демонстрацию.
- Уточнена область CSS-селекторов демонстрации для независимости от порядка загрузки стилей.
- CSS появления страниц ограничен областью соответствующего reveal-root.
- В `ProgressiveBlur` добавлена необязательная индивидуальная маска слоя с сохранением прежней маски по умолчанию.
- Добавлены токены semibold и белых полупрозрачных поверхностей.
- Next.js и `eslint-config-next` обновлены с 16.1.6 до 16.4.6; обновлён `pnpm-lock.yaml`.
- В конфигурацию добавлено `agentRules: false`; обновлены README, AGENTS и generated type references.
- Обновлены дизайн-система, профильные спецификации и оба структурных JSON.
- Добавлен сохранённый отчёт Яндекс.Метрики за 28 октября — 24 ноября 2026 года в Markdown и JSON.
- Добавлен этот патчноут для включения в общий коммит.

## Ограничения и статус проверки

- Патчноут составлен чтением Git diff и исходников. При его подготовке и сохранении сборка, тесты, линтеры, валидаторы и браузерные проверки не запускались: задача состояла в инвентаризации и создании документации. Успешное прохождение проверок здесь не заявляется.
- Визуальная оценка не проводилась.
- CEO Simulator нельзя считать доступной новой игрой: вход в него отключён.
- Утверждения о росте метрик присутствуют в текстах кейсов; этот документ не подтверждает их фактическую основу.
- В `docs/specs/games.md` перечисление состояний ещё пропускает новый `FINAL_INTRO`.
- `components/motion/PageRevealSequence.tsx` отмечен Git как изменённый, но на момент инвентаризации текстового diff для него нет.
- На момент подготовки новые файлы находятся в untracked. `git commit -a` их не включает; общий коммит должен включать и новые компоненты, шрифты, медиа, отчёты и этот файл.

## Полный состав пакета

Снимок файлов на момент подготовки, включая сам патчноут. `M` — изменён, `A` — новый файл, `D` — удалён. Обозначение `A` здесь описывает новый файл в пакете и не означает, что он уже добавлен в staging.

| Статус | Файл |
| --- | --- |
| M | `AGENTS.md` |
| M | `README.md` |
| M | `app/globals.css` |
| M | `app/not-found.tsx` |
| M | `app/scroll-restoration-script.ts` |
| M | `app/work/[slug]/page.tsx` |
| M | `components/design-system/ProgressiveBlur.tsx` |
| M | `components/design-system/progressive-blur.module.css` |
| M | `components/games/CharacterPlayground.tsx` |
| M | `components/games/DeferredGameModeShell.tsx` |
| M | `components/games/GameModeShell.tsx` |
| M | `components/games/GamesEntry.tsx` |
| M | `components/games/PixelPerfect.tsx` |
| M | `components/games/ceo-simulator/config.ts` |
| M | `components/games/ceo-simulator/directives.ts` |
| M | `components/games/ceo-simulator/entities.ts` |
| M | `components/games/ceo-simulator/game-state.ts` |
| M | `components/games/ceo-simulator/metrics.ts` |
| M | `components/games/character-playground.module.css` |
| M | `components/games/games-entry.module.css` |
| M | `components/games/pixel-perfect-copy.ts` |
| M | `components/home/HomeShowcase.tsx` |
| M | `components/home/home-showcase.module.css` |
| M | `components/media/GalleryLightbox.tsx` |
| M | `components/media/GalleryLightboxRuntime.tsx` |
| M | `components/media/GalleryLightboxScope.tsx` |
| M | `components/media/gallery-lightbox.module.css` |
| M | `components/media/lightbox-context.ts` |
| M | `components/motion/PageRevealSequence.tsx` |
| M | `components/motion/page-reveal-sequence.module.css` |
| M | `components/navigation/AnimatedTopCard.tsx` |
| M | `components/navigation/NavigationLifecycleProvider.tsx` |
| M | `components/navigation/TopCard.tsx` |
| M | `components/navigation/top-card.module.css` |
| M | `components/sections/PortfolioMotionDemo.tsx` |
| M | `components/sections/PortfolioMotionDemoRuntime.tsx` |
| M | `components/sections/ScrollToTopButton.tsx` |
| M | `components/sections/WorkArticle.tsx` |
| M | `components/sections/WorkArticleOutline.tsx` |
| M | `components/sections/WorkShortSummaryToggle.tsx` |
| M | `components/sections/portfolio-motion-demo.module.css` |
| M | `components/sections/scroll-to-top-button.module.css` |
| M | `components/sections/work-article-outline.module.css` |
| M | `components/sections/work-short-summary-toggle.module.css` |
| M | `components/shell/PersistentSiteFrame.tsx` |
| M | `components/shell/site-shell.module.css` |
| M | `content/pages/about.mdx` |
| M | `content/pages/not-found.mdx` |
| M | `content/site/top-card-to-profile.mdx` |
| M | `content/work/familia.mdx` |
| M | `content/work/goldenapple.mdx` |
| M | `content/work/medicine.mdx` |
| M | `content/work/portfoliocase.mdx` |
| M | `content/work/vk.mdx` |
| M | `content/work/zvuk.mdx` |
| M | `design-system-spec.md` |
| M | `docs/specs/case-blocks-reference.md` |
| M | `docs/specs/games.md` |
| M | `docs/specs/portfolio-analytics-metrics-spec.md` |
| M | `docs/specs/portfolio-case-json-structure.md` |
| M | `docs/specs/product-case-writing-rules.md` |
| M | `docs/specs/site-and-pages-mdx-structure.md` |
| M | `lib/content/mdx-components.tsx` |
| M | `lib/content/media-metadata.server.ts` |
| M | `lib/content/schemas.ts` |
| M | `lib/content/site.server.ts` |
| M | `lib/content/types.ts` |
| M | `lib/content/work.server.ts` |
| M | `next-env.d.ts` |
| M | `next.config.mjs` |
| M | `package.json` |
| M | `pnpm-lock.yaml` |
| M | `portfolio-structure.json` |
| M | `portoflio-structure.json` |
| D | `public/media/about/gallery/1-full.png` |
| D | `public/media/about/gallery/1.png` |
| D | `public/media/about/gallery/1@2x.png` |
| D | `public/media/about/gallery/2-full.png` |
| D | `public/media/about/gallery/2.png` |
| D | `public/media/about/gallery/2@2x.png` |
| D | `public/media/about/gallery/6-full.png` |
| D | `public/media/about/gallery/6.png` |
| D | `public/media/about/gallery/6@2x.png` |
| M | `public/media/cases/familia/preview.png` |
| M | `public/media/cases/familia/preview@2x.png` |
| M | `public/media/cases/zvuk/preview.png` |
| M | `public/media/cases/zvuk/preview@2x.png` |
| M | `public/media/top-card/avatar_profile.png` |
| M | `tests/games/ceo-simulator.test.mjs` |
| A | `PATCHNOTES.md` |
| A | `app/about/about-contact-chips.module.css` |
| A | `components/media/WorkGallery.tsx` |
| A | `components/media/WorkGalleryAvailability.tsx` |
| A | `components/navigation/RoundButton.tsx` |
| A | `components/navigation/ScrollDockTopCard.tsx` |
| A | `components/navigation/round-button.module.css` |
| A | `components/sections/WorkCaseMetrics.tsx` |
| A | `components/sections/WorkNextCase.tsx` |
| A | `components/sections/portfolio-motion-demo-private/Inter-Variable.woff2` |
| A | `components/sections/portfolio-motion-demo-private/TopCard.tsx` |
| A | `components/sections/portfolio-motion-demo-private/font.ts` |
| A | `components/sections/portfolio-motion-demo-private/home-showcase.module.css` |
| A | `components/sections/portfolio-motion-demo-private/site-shell.module.css` |
| A | `components/sections/portfolio-motion-demo-private/tokens.module.css` |
| A | `components/sections/portfolio-motion-demo-private/top-card.module.css` |
| A | `components/sections/portfolio-motion-demo-private/types.ts` |
| A | `components/sections/portfolio-motion-demo-private/work-short-summary-toggle.module.css` |
| A | `components/sections/work-case-metrics.module.css` |
| A | `components/sections/work-next-case.module.css` |
| A | `docs/analytics/reports/automated/2026-10-28--2026-11-24-metrica.json` |
| A | `docs/analytics/reports/automated/2026-10-28--2026-11-24-metrica.md` |
| A | `lib/content/work-metric-labels.ts` |
| A | `public/fonts/seo-simulator/OFL.txt` |
| A | `public/fonts/seo-simulator/RobotoCondensed-Variable.ttf` |
| A | `public/media/about/gallery/1-full.webp` |
| A | `public/media/about/gallery/1.webp` |
| A | `public/media/about/gallery/1@2x.webp` |
| A | `public/media/about/gallery/2-full.webp` |
| A | `public/media/about/gallery/2.webp` |
| A | `public/media/about/gallery/2@2x.webp` |
| A | `public/media/about/gallery/6-full.webp` |
| A | `public/media/about/gallery/6.webp` |
| A | `public/media/about/gallery/6@2x.webp` |
| A | `public/media/about/link-24-black-refined.svg` |
| A | `public/media/top-card/back-36.svg` |
| A | `public/media/top-card/close-56.svg` |
| A | `public/media/top-card/gallery-36.svg` |
| A | `public/media/top-card/lightning-24.svg` |
| A | `public/media/top-card/profile-36.svg` |
