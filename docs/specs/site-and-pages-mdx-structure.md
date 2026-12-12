# Site and Static Pages MDX Structure

## 1. Purpose
Контракт для:
- глобальных настроек сайта (`content/site/home.mdx`);
- navigation top-card (`content/site/top-card-*.mdx`);
- статических страниц (`content/pages/about.mdx`);
- страницы `404`, рендерящейся в кейсовом шаблоне (`content/pages/not-found.mdx`).

## 2. Home Settings (`content/site/home.mdx`)

### Frontmatter (required)
- `title: string`
- `seo.siteUrl: string (url)`
- `seo.siteName: string`
- `seo.defaultTitle: string`
- `seo.defaultDescription: string`

### Frontmatter (optional)
- `seo.robotsIndexByDefault: boolean` — default `true` при отсутствии.
- `subtitle: string`
- `itemStickers: Record<workSlug, NonEmptyArray<internalSvgPath>>`
- `gameItems: Record<gameSlug, { label: string, subtitle: string }>`
- `plannedItems: Record<plannedSlug, { label: string, subtitle: string, statusLabel: string }>` — будущие кейсы без страницы и собственного preview; все строки непустые, slug соответствует общему формату списка.
- `seo.defaultOgImage: string`
- `seo.faviconUrl: string`

### Item sticker mapping
- `itemStickers` настраивает sticker только для элементов списка главной; frontmatter кейсов не меняется.
- Ключ — work slug, который обязательно должен присутствовать среди slug в body этого же `home.mdx`.
- Значение — непустой массив внутренних путей; каждый путь начинается с `/` и заканчивается на `.svg`.
- HomeShowcase рендерит SVG справа сверху у элемента параллельно годовой скобке слева. Один SVG статичен, несколько сменяются по порядку каждые 200ms; активирование сбрасывает кадр, деактивирование останавливает таймер. Сохранены hover/focus, reveal-ready, задержка появления 280ms и opacity/blur 700ms, поворот -15deg и parallax 50%; на mobile оба слоя скрыты. Скобка/год появляются без дополнительной задержки за 1120ms. Их совместное движение от курсора рассчитывается по общему блоку года независимо от активного кейса; сглаживание, амплитуда и reduced-motion fallback определены в [каноническом разделе Home showcase motion дизайн-системы](../../design-system-spec.md#home-showcase-motion).
- Отсутствие ключа означает отсутствие sticker-конфигурации у опубликованного элемента; отображение года от itemStickers не зависит. Будущие кейсы из `plannedItems` используют только первый стикер из `itemStickers.globus` при сборке, без смены кадров и копирования путей в собственные записи.
- Несуществующий в body ключ считается ошибкой контракта и останавливает загрузку.

```yaml
itemStickers:
  portfoliocase:
    - "/media/cases/portfoliocase/sticker-codex.svg"
    - "/media/cases/portfoliocase/sticker-puffy-sparkle-darker-violet.svg"
    - "/media/cases/portfoliocase/sticker-github.svg"
    - "/media/cases/portfoliocase/sticker-segmented-circle.svg"
    - "/media/cases/portfoliocase/sticker-puffy-star-darker-yellow.svg"
  globus:
    - "/media/cases/globus/sticker-clock-neutral.svg"
```

### Body
- Управляет табами и секциями списка кейсов на главной.
- С начала внутреннего перехода hover/focus и reveal-ready больше не открывают кейсы: активное состояние и намерения сбрасываются, preview-портал снимается вместе с AnimatePresence. Блокировка действует до завершения, отмены или восстановления после сбоя; после отмены нужен новый hover/focus, прежнее превью не восстанавливается. Каноническое поведение: [Home showcase motion](../../design-system-spec.md#home-showcase-motion). Маршруты и static export не меняются.
- Формат:
  - табы разделяются строкой `---`;
  - первая строка каждого таба обязательна: `## Название таба`;
  - внутри таба `### Заголовок секции` начинает новую секцию;
  - далее следует список slug: `- my-case-slug`;
  - список до первого `###` поддерживается как секция без заголовка.
- Порядок табов в файле определяет направление переключения в UI; первый таб открыт по умолчанию.
- На mobile горизонтальный swipe в области на всю ширину экрана ниже вкладок переключает соседнюю вкладку без зацикливания: влево — следующая, вправо — предыдущая. Область включает отступ до списка, строки и пустое пространство до нижнего края viewport; контент не сдвигается. Порог, фиксация направления и подавление synthetic click определены в [Home showcase motion](../../design-system-spec.md#home-showcase-motion). Вертикальная прокрутка, обычные ссылки и keyboard activation сохраняются; controls и вложенные прокручиваемые widgets исключены. Используется общий путь активации вкладки с существующими анимациями и sessionStorage.
- Любая активация вкладки, включая повторное нажатие и быстрый возврат, сразу сбрасывает состояние кейса: пузырь, год, стикеры и preview исчезают без таймера закрытия и exit fade, текст возвращается в исходное положение без transition. Восстановление hover требует следующего допустимого hover/focus кейса в активной панели; возврат на вкладку сам по себе его не восстанавливает. Каноническое правило: [Home showcase motion](../../design-system-spec.md#home-showcase-motion).
- Внутри вкладки кейсы перечисляются по убыванию года; при одинаковом годе сохраняется текущий авторский порядок. Порядок задаётся строками body, без автоматической сортировки.
- В текущем `home.mdx` каждый таб содержит один список без заголовка секции; прежние `###` сохранены однострочными MDX-комментариями `{/* ### Заголовок */}`. «Опыт»: `goldenapple`, `zvuk`, `medicine`, `familia`; «Авторское»: `portfoliocase` (2026), по убыванию года с сохранением авторского порядка внутри года. Globus, VK и анонсы `media-and-gallery`, `mini-games`, `content-automation` временно скрыты однострочными MDX-комментариями; существующие файлы кейсов, маршруты и медиа сохранены. Конфигурации `plannedItems` и `itemStickers.globus` сохранены YAML-комментариями: активные ключи этих полей должны присутствовать среди slug body. Игры доступны через маскота независимого `GamesExperience` только при `ENABLE_GAMES=true` на `/` и desktop по [ДС — Games Experience](../../design-system-spec.md#games-experience-gamesexperience). Локальный `.env.local` и GitHub Pages явно задают `ENABLE_GAMES=true`; при отсутствии переменной серверный флаг `lib/features.ts` сохраняет fallback `false`. Активна только Pixel Perfect; CEO Simulator остаётся отключённым. Смена флага требует пересборки статики. В отключённой сборке `app/page.tsx` исключает все `gameItems` и анонс `mini-games`, если он восстановлен, не монтирует `GamesExperience` и маскота; layout не добавляет игровой bootstrap. Флаг не восстанавливает закомментированные элементы. Валидация MDX и механизм фильтрации в сборщике списка страницы сохраняются.
- Метрики кейсов — разрешённые renderer-owned строки `HOME_METRIC_LABELS` из общего `lib/content/work-metric-labels.ts`, используемые HomeShowcase и шапкой кейса; на desktop чипы находятся справа от заголовка/подзаголовка, на mobile — под ними, а из короткого блока убраны; hover/focus показывает каноническую расшифровку по [ДС — Semantic text usage](../../design-system-spec.md#semantic-text-usage). Короткий блок сразу предшествует полному рассказу через разделитель «Подробный кейс»; вызов переключателя временно закомментирован на всех viewport по [Work short-summary motion](../../design-system-spec.md#work-short-summary-motion); для записей с опциональным work frontmatter `homeDisplay: { title, product, primaryMetric }` список показывает название фичи и подпись с названием продукта, затем иконкой роста и основной метрикой, без текстового разделителя. Полный набор показателей отображается светло-серыми чипами с серыми подписями и иконками роста под описанием preview; форма и отступы определяются каноническим Home showcase motion. Записи без `homeDisplay` сохраняют прежний список с иконками роста; исходный `subtitle` остаётся источником года и заголовка страницы. Иконка и её оформление заданы в [Home showcase motion](../../design-system-spec.md#home-showcase-motion). Набор подписей VK задан в каноническом разделе [Home showcase motion](../../design-system-spec.md#home-showcase-motion). `subtitle` кейса не выводится как роль/формат на главной; период используется для группировки годовой скобки.
- Globus сейчас закомментирован на главной. При восстановлении действует сохранённое исключение: заголовок использует второстепенный цвет из [Home showcase motion](../../design-system-spec.md#home-showcase-motion). Карточка сохраняет hover, preview и стикер, использует обычный курсор-стрелку (`cursor: default`) и не открывает кейс с главной; связь `/work/globus` сохранена в комментарии кода. Подробная страница доступна по прямому адресу.
- Источник карточек и preview кейсов остается `content/work/*.mdx` (`published` only).
- Если задано необязательное поле `gameItems`, его элементы перечисляются в body как обычные slug. Они показывают `label` и `subtitle` из frontmatter, реагируют на hover, но не открывают страницу и не имеют preview. В текущем `home.mdx` поле не задано: при включённом build-флаге игры доступны через независимый `GamesExperience`. При отключённом флаге элементы `gameItems` не передаются в отображаемые вкладки.
- Сейчас `plannedItems` и три slug анонсов закомментированы в `home.mdx`; анонсы не отображаются. При восстановлении элементы `plannedItems` перечисляются в body как обычные slug. Название и статус берутся из frontmatter, период из `subtitle` участвует в группировке года. Вместо метрик отображается `statusLabel`: «Подготовка кейса» у «Медиа и галерея» (`media-and-gallery`) и «Автоматизация контента» (`content-automation`), «В разработке» у «Мини игры» (`mini-games`). При восстановлении анонс `mini-games` дополнительно требует `ENABLE_GAMES=true`; остальные два не зависят от этого флага. Все три имеют `subtitle: "2026 · Авторское"`. Заголовок серый, hover и первый стикер используют некликабельную ветку Globus; элемент — `span` без `href`, link-role и клавиатурной навигации. Собственное preview и события аналитики открытия preview не создаются. Три кейса используют один декоративный Globus preview со стабильным ключом и video DOM при прямом переключении между ними; при отсутствии донора preview не показывается. Более светлая синяя перекраска с различиями по тону (умеренная SVG gamma + полный accent-blue в screen), маска по краям media без внутреннего отступа с сохранением размера видео, белая подложка и локальное отсутствие blur при появлении/выходе и loading/handoff задаются каноническим правилом [Home showcase motion](../../design-system-spec.md#home-showcase-motion). Globus и остальные preview сохраняют исходные цвета и motion. Отдельные страницы и `content/work` для будущих кейсов не нужны.

## 2.1 Link Preview Settings (`content/site/link-preview.mdx`)

### Frontmatter (required)
- `title: string`
- `description: string`
- `url: string`

### Frontmatter (optional)
- `type: "website" | "article"` — default `"website"` при отсутствии.
- `image: string`

### Behavior
- This file defines the shared Open Graph and Twitter preview metadata.
- Preview cards are intentionally identical across all pages.
- Work, About and 404 inherit the common document title from `app/layout.tsx`; their frontmatter title supplies visible content, not a page-specific metadata title. Page-level metadata supplies description and canonical. Work canonical is derived from slug; About/404 use their frontmatter canonical.

## 3. Top-Card Settings (`content/site/top-card-*.mdx`)

### Supported files
- `top-card-to-profile.mdx`
- `top-card-to-home.mdx`
- `top-card-default.mdx`

### Frontmatter (required)
- `photo: string`
- `title: string`
- `subtitle: string`
- `link: string` (только внутренний путь, начинается с `/`)

### Frontmatter (optional)
- `icon1: string`
- `icon2: string`
- `icon3: string`
- `icon4: string`

### Body
- Может содержать markdown/MDX-заметки, но в текущем UI не отображается.

- `top-card-to-profile.mdx` supplies the home role subtitle `Дизайнер продукта` through the existing `subtitle` field. Home shows name/subtitle followed directly by tabs, without a separate introduction paragraph or direct-contact row. Contact links are rendered only by the shared three-button toolbar nav on About and 404, per [About contact buttons](#about-contact-buttons). Typography and layout follow [Home Top Card](../../design-system-spec.md#home-top-card).

### Hover behavior
- Navigation top-card variants share the filled rest and hover states in the canonical [Top Card contract](../../design-system-spec.md#top-card-card), including mobile and reduced motion. The home card uses the same states as “На главную”, with no glass bubble, cursor-following effect, return-home hold/fade or right arrow. Keyboard focus retains its outline.

### Layout
- Navigation top cards contain only the avatar in the persistent circular stage; detached title/subtitle/decorative icons follow in the page stack before the route heading. Geometry and interaction states follow the canonical [Top Card](../../design-system-spec.md#top-card-card) and [Round Button](../../design-system-spec.md#round-button) contracts. Published case routes add a “Галерея” RoundButton beside “Назад”, using `/media/top-card/gallery-36.svg`; activation retains visual click feedback and opens the separate full-case Gallery-block image/video overview in both reading modes, excluding standalone media, native images and inline stickers, following [Case media overview](../../design-system-spec.md#case-media-overview). Overview uses the shared neutral panel and shadowed inset white media container, larger upper inset, named dialog without visible header, collective grid clipping and viewport-directed progressive backdrop with fade per the canonical overview section. Desktop retains its preview sizes, has a close icon with muted circular backing matching the mobile grab and equal visible edge/container gaps in the gray upper-right corner instead of grab, and enters with strictly vertical spring translation from above with scale plus quick window-opacity fade; mobile retains its internal muted grab and strictly vertical entrance from below the viewport with a short spring tail per [Mobile case and navigation contract](../../design-system-spec.md#mobile-case-and-navigation-contract). Media close returns to the overview; its text preview uses the source full-case heading and paragraph, and context activation closes both layers before scrolling to the case destination per the canonical lightbox rule. The shared first-visit text-preview onboarding follows that same rule. Overview close restores the original case focus and scroll without a restoration focus ring; genuine keyboard navigation retains its focus indication. Published case navigation contains Back, an available Gallery action, and Avatar linking to /about, in that order. Case Back targets the known adjacent published case, including after Next case; otherwise it retains its Home target. It follows the semantic Back and restoration contract in design-system-spec.md#persistent-shell-and-top-card-motion. Home keeps its existing avatar activation; ordinary About entry keeps its existing Back activation, with the case-origin exception below. One persistent avatar wheel survives home/case/about transitions; home-to-case does not swap the avatar content. The collapsed stack has Avatar above Gallery above Back. Opening a case expands Gallery and Avatar into their slots while Back remains at the origin. Case Avatar activation preserves the existing Avatar and Back contents without any internal wheel; Back remains the upper layer after horizontal collapse. The stack reuses animateDockProgress approach and finite spring-tail mechanics from the scroll dock, with independent Gallery/Avatar phases for expansion and collapse; docked route choreography overlaps its phases according to the canonical persistent-shell motion contract, without adding a second delay at handoff. Before the lifecycle collects exit targets, Avatar capture synchronously removes Gallery from the page-exit selector and cancels an existing Gallery-wrapper exit, preserving visibility and mounting through the complete collapse. When About is reached by a case Avatar, its sole Back action returns to that exact case; no additional Home button is rendered. The origin is held only in the persistent shell for this internal transition and cleared on browser navigation or leaving About; ordinary About entry retains its original Back-to-home behavior. No storage or global route mapping change is introduced. During scroll docking Gallery rotates on the inner quarter-circle and Avatar on the outer circle at twice its radius; without Gallery Avatar uses the adjacent radius. Both icons remain upright, share translation and angular phase, and preserve spacing with the existing toolbar gap. Alignment compensation belongs to the whole toolbar once; nested stages have zero margin, per the canonical Top Card geometry. Gallery remains mounted throughout Avatar collapse and does not exit with page opacity/blur in that transition. Gallery is excluded from page-content exit on both Avatar and Back activation. Gallery stays opaque during approach; when Back becomes the upper collapsed control, covered lower layers hide after both staggered controls reach their first zero crossing and the same spring tail continues on Back, per the canonical motion contract. Other collapse variants retain their existing visibility handling. Hidden controls are inert. Interruption, recovery, reduced motion, resize and browser navigation cancel pending motion and resolve the appropriate geometry; browser navigation retains toolbar opacity/blur only. Avatar hover is the same reusable hover on home and cases. Hover is gated only by explicitly owned initial reveal, wheel, click deformation, pending wheel switch, browser toolbar fade and the existing dock/orbit/stack motion per the canonical Top Card contract. Each owner releases its gate when cancelled; snapshot replacement clears cancelled wheel/deformation deadlines while retaining an active initial backing reveal. No subtree/ancestor animation scanning, hover feedback loop or added profile-return delay is used; icon reveal and backing hover start together once real motion gates clear. Canonical geometry and motion: design-system-spec.md#top-card-card and #persistent-shell-and-top-card-motion. Other routes and PortfolioMotionDemo retain their existing layouts.

## 4. Static Pages (`content/pages/about.mdx`)

### Supported files
- `about.mdx`

### Frontmatter (required)
- `title: string`
- `description: string`
- `canonical: string`

### Body
- Основной контент страницы в markdown/MDX.
- Поддерживаются встроенные MDX-компоненты из `lib/content/mdx-components.tsx`.
- Для media-контента доступны `<Media />` и `<Gallery> ... </Gallery>`.

### About contact buttons
- `PersistentSiteFrame` keeps one shared renderer-owned Telegram, Email and GitHub nav beside Back inside the persistent scroll-dock toolbar on About and 404. Both routes use the same component instances, destinations and original-color service logos, so updates apply to both automatically. The shared three-button toolbar nav is the only contact block on these routes; neither MDX body contains a duplicate list. RoundLink opens every destination in a new tab/context with noopener/noreferrer, and retains the Russian service name as its accessible label. Hover and keyboard focus do not show floating text or link icons. ScrollDockTopCard owns contact expansion/collapse and shared scroll/route motion; forward About→Home contracts contacts in the existing Case→Home final-approach phase, without preliminary collapse. Entry has no separate contact blur; browser restoration retains the existing shared toolbar recovery. Geometry, choreography, hover gates, interruption and reduced-motion behavior follow [About contact buttons in the design system](../../design-system-spec.md#about-contact-buttons). No frontmatter fields or MDX parsing rules change.

### About gallery media
- Блок «А так я выгляжу» содержит шесть карточек в порядке `1.webp`, `2.webp`, `3.mp4`, `4.png`, `5.mp4`, `6.webp` из `public/media/about/gallery/`. На desktop для шести карточек сохраняется разбиение 3 + 3; на mobile используется полноширинная лента по мобильному контракту ДС; все производные имеют соотношение 3:4.
- Фото `1`, `2`, `6` подготовлены из `IMG_1898.HEIC`, `IMG_2275.HEIC`, `IMG_1480.HEIC` соответственно: WebP 240×320 (base), 480×640 (`@2x`), 1440×1920 (`-full`). Старые PNG-версии этих трёх фото удалены; исходники HEIC в public не добавляются. Фото `4.png` и его производные сохраняются.
- Видео `3` восстановлено без перекодирования из опубликованного коммита `2473cc21c57f7e624ae03e46673d234aa5da33b8`: хронометраж около 6,07 секунды, 30 fps, соотношение 3:4, SDR BT.709, без аудиодорожек. Inline — 480×640, `-full` — 1440×1920; каждый размер доступен как MP4/H.264 с faststart и WebM/VP9. Видео `5` и его производные сохраняются.
- Всего остаются 20 опубликованных файлов: четыре фото по три версии и два видео по четыре. Loader автоматически связывает `@2x` / `-full` фото и пары WebM/MP4; для локальных PNG/WebP/SVG/MP4 читает intrinsic dimensions. Правила выбора разрешения и загрузки изображений определены в [Image request policy ДС](../../design-system-spec.md#image-request-policy): base/retina участвуют в inline, full предназначен для lightbox.
- Существующий video lifecycle сохраняется: inline `autoplay`, `muted`, `loop`, `playsInline`, `preload="metadata"`; отдельной viewport-lazy загрузки видео нет, autoplay может начать полную загрузку inline-версии. Полноразмерные video sources подключаются в lightbox с существующим low→full handoff.

## 5. Not Found Page (`content/pages/not-found.mdx`)

### Frontmatter (required)
- `title: string`
- `subtitle: string`
- `description: string`
- `canonical: string`

### Body
- Рендерится через тот же `WorkArticle`, что и кейсы.
- Работает без `WorkShortSummaryProvider`: отсутствие контекста кейса допустимо по [правилу Case media overview в ДС](../../design-system-spec.md#case-media-overview).
- Использует MDX variant `work`.
- Заголовок — `404`, подзаголовок — `Страница не найдена`, без принудительного мобильного переноса заголовка.
- Верхний toolbar переиспользует кнопку назад на главную и тот же общий contact nav, что и обычная About, по [каноническому правилу ДС](../../design-system-spec.md#about-contact-buttons). Detached имя/роль не рендерятся. Mapping неизвестного маршрута остаётся `default`.
- Loader рендерит только body `not-found.mdx`; контакты выводятся общим toolbar, без отдельного блока в MDX.

## 6. Validation and Loading
- CLI `scripts/content-validate.mjs` классифицирует MDX по первой директории относительно `content` через `scripts/content-validation.mjs`: `work`, `pages`, `site`. Имена родительских папок checkout, включая `/home/runner/work/`, не влияют на тип контента. Пути вне content root не классифицируются.
- Лёгкие CLI-проверки разделены по типам: `work` проверяет обязательные metadata, совпадение slug с именем файла и canonical `/work/${slug}`; `pages` — обязательные `title`, `description`, `canonical`; `site` — парсинг frontmatter и общие проверки media/внутренних ссылок, без требований кейсов и страниц. Полные контракты frontmatter остаются в Zod, CLI их не дублирует. Набор допустимых work-ссылок строится только из файлов типа `work`.
- `tests/content-validation.test.mjs` покрывает POSIX/Windows-пути, выход за content root, правила разных типов контента и запуск CLI из checkout с `work/pages` в родительском пути. Content validation workflow запускает эти тесты и `pnpm content:validate`; deploy workflow выполняет их до сборки и загрузки статического артефакта. Ошибка любого шага блокирует публикацию.
- Runtime-источник контракта frontmatter — Zod в `lib/content/schemas.ts`; optional поля с defaults не обязательны в исходном MDX.
- `gameItems` поддерживается schema/loader и `HomeShowcaseConfig`. Ручной `HomeFrontmatter` сейчас не содержит этого поля; он не определяет runtime-валидацию и не является полной копией схемы.
- `lib/content/site.server.ts` дополнительно fail-fast проверяет, что каждый ключ `itemStickers`, `gameItems` и `plannedItems` присутствует среди slug, реально перечисленных в body `home.mdx`; один slug не может одновременно быть игрой и будущим кейсом. При сборке списка `app/page.tsx` также отклоняет совпадение будущего кейса с опубликованным work entry. `plannedItems` поддерживается схемой, типами и loader.
- Загрузка и рендер выполняются через `lib/content/site.server.ts`.
- Runtime-зависимости не расширяют MDX-контракт: корневой layout импортирует лёгкий `GamesExperienceEntry` только внутри включённой ветки build-флага; эта клиентская граница использует SSR-enabled dynamic import `GamesExperience`, чтобы не объединять игровую реализацию с initial chunks отключённой страницы. Inline media, модалка, debug UI и demo разделяются по [ДС — Client runtime loading](../../design-system-spec.md#client-runtime-loading). Отключённые игры не получают initial HTML/RSC reference; существующий SSR маскота/frame при включённых играх сохраняется.

## 7. Motion and Reveal Contract
- Metric chips from HOME_METRIC_LABELS sit below the description inside the same animated and measured caption block; planned donor previews omit them. Wrapping whole chip labels and light-gray chip styling with gray labels/growth icons follow the canonical Home showcase rule. Preview titles/descriptions render authored strings directly with ordinary browser wrapping, without typography processing. The optional editorial title under a Home work preview is `HomeWorkEntry.previewTitle`, passed from work frontmatter without a fallback. It renders above the description in their shared existing animated block; missing title preserves description-only rendering, missing description omits the block. Portrait previews place an independently sized adaptive title/description column to the right and center it vertically against the media; its width and media-to-text gap follow the canonical Home showcase rule rather than the remaining square area; landscape and square previews retain text below and center the complete media/text composition vertically on the viewport, with two-line minimum title and description blocks and natural expansion for longer text. Media and text appear at their final measured positions without separation or recentering animation in either orientation. Existing media visibility effects remain; the complete caption block enters with opacity and a small upward translation per the canonical Home showcase rule. Measured composition and final text placement stay unchanged. Gap, reserved line heights, reduced motion and measured centering choreography follow the canonical Home showcase rule. Placement, title typography and spacing are canonical in [Home showcase motion](../../design-system-spec.md#home-showcase-motion). Caption is `HomeWorkEntry.previewCaption`: the work loader prioritizes the approved optional work frontmatter `previewCaption`, then falls back to the nonempty body of the exact `Мой вклад` short-summary section. Without either source the caption is omitted; differently named sections are not substituted. Planned donor previews have neither title nor caption. Approved standalone titles and captions leave short/full case copy unchanged; Home frontmatter is unchanged. Source mapping is canonical in [the case contract](portfolio-case-json-structure.md#shortsummary-rules); caption layout, local gap, readiness-gated delay, separate movement/opacity tracks and reduced-motion lifecycle follow [Home showcase motion](../../design-system-spec.md#home-showcase-motion), with fractional transform rendering per [Text animation](../../design-system-spec.md#text-animation).
- Home (`/`) uses `SiteShell` plus a custom `HomeShowcase` motion path. The top card is still rendered through `AnimatedTopCard`, while the showcase area owns its own list/preview/hover motion.
- About (`/about`), work detail (`/work/[slug]`), and not-found (`/404`) use `SiteShell`, which applies:
  - persistent top-card replacement owned by `PersistentSiteFrame` through `components/navigation/AnimatedTopCard.tsx`;
  - sequential page reveal through `components/motion/PageRevealSequence.tsx`.
- Static page and MDX content do not expose motion controls in frontmatter. Motion is renderer-defined and must stay consistent across pages.
- MDX elements rendered through `lib/content/mdx-components.tsx` participate in page reveal via `components/motion/MdxMotionComponents.tsx`.
- The reveal language for page content is fixed to soft `opacity + blur + translateY` sequencing. New page-level motion variants should not be introduced through content files.
- The page-reveal sequence is split into two synchronized tracks inside `components/motion/page-reveal-sequence.module.css`:
  - `pageRevealVisibility` controls `opacity + blur`;
  - `pageRevealMove` controls `translateY`.
- Current page-reveal timing contract:
  - visibility track: `0.7s`, `cubic-bezier(0.22, 1, 0.36, 1)`;
  - move track: `1.12s`, `cubic-bezier(0.18, 0.88, 0.28, 1)`;
  - shared stagger: `calc(var(--page-reveal-index, 0) * 80ms)`;
  - initial offset: `translateY(28px)`.
- Per-target readiness waits only for opacity/filter visibility animations; movement can continue. Full-animation waiting is lifecycle cleanup, not the Home glass/preview readiness gate.
- Bottom page padding is still renderer-controlled. `components/shell/BottomPaddingController.tsx` must re-check trim state after `load` and `app:scroll-restored` so reload/scroll-restore does not collapse the page container height incorrectly.
- Browser navigation (back/forward through browser controls, gestures, keyboard or history menus, new document entry, reload and BFCache restoration) uses only opacity and blur for the complete top-card toolbar. Cancel wheel, click deformation, dock-return and Gallery orbit; replace content and place the group at its final restored geometry without animated translation, rotation or scale. Use the existing ambient entry opacity/blur timing and blur limit; reduced motion resolves immediately. Native scroll restoration keeps placement instant until explicit user scroll intent or a new internal link activation; ordinary user scrolling and internal site navigation retain their existing movement. Same-path history entries also resolve the fade without requiring a pathname commit. Canonical motion contract: [Persistent shell and top-card motion](../../design-system-spec.md#persistent-shell-and-top-card-motion).
- Document navigation and reload scroll restoration follow the canonical [Persistent shell and top-card motion](../../design-system-spec.md#persistent-shell-and-top-card-motion) contract; MDX links do not configure scroll restoration through content. The existing document/reload scroll-restoration script and browser restoration remain unchanged. Semantic Back traverses native browser history only when its target is the known adjacent site entry; direct entry or an unknown previous entry safely falls back to a normal link at the page top. On a published case, Back targets the known adjacent published case when present, including after Next case; consecutive case returns follow the trail one entry at a time. Otherwise the existing Home target remains. Direct document entry, reload and invalidated trails do not infer a previous case. The provider keeps lightweight adjacent-entry path/scroll metadata only to predict toolbar geometry, never to replay scroll. It does not edit private router history state. An expected internal Back traversal preserves toolbar choreography, while browser-operated back/forward retains its fade and immediate geometry. Ordinary internal links, including Next case, Home case and MDX page links, use the shared navigation lifecycle and open at the top. There is no per-route scroll map, restoration retry loop, stabilization timer or second scroll writer for native Back. Hash entries invalidate the known adjacent trail; hashes, external/download/new-window links and modified clicks retain their normal behavior.
- Case-to-Home and case-to-About navigation retain the persistent toolbar across route commit. A shared app:navigation-start notification starts toolbar choreography for toolbar controls and ordinary internal route links, including Next case cards, Home links and MDX links; modified clicks, external/download/new-window links, hashes and same-path anchors keep their normal behavior. From a fitting desktop scroll dock, first move the complete group along the existing compact U-shaped, arc-length-normalized return while Gallery and Avatar rotate back to the horizontal row. At 98% of the positional approach, finish the angular remainder at its horizontal endpoint and begin horizontal collapse immediately, overlapping the positional spring tail without a second delay. Case-to-About never runs a content wheel: Back is the upper layer after collapse. At the first zero crossing, lower controls covered by Back become hidden and remain hidden through the negative overshoot. The same unmodified spring value continues driving the upper Back along the former Avatar endpoint tangent, preserving transferred displacement and velocity; there is no clamp, replacement spring or discarded tail. About Back to its source case mirrors the sequence: expand horizontally, then start the mirrored U movement at 98% expansion toward the restored case dock or, before the docking boundary, the predicted in-flow viewport slot. An in-flow return keeps Gallery and Avatar horizontal. The toolbar remains fixed at its predicted endpoint until native Back scroll reaches the saved position, clamped to the reachable document range, and all return motion finishes; only then hand it back to the matching flow slot or commit the dock. Route commit and app:scroll-restored are readiness signals, not proof that native scroll restoration has finished; no additional scroll writer, stabilization timer or restoration loop is introduced. Ordinary case-to-case links reuse return/collapse and then expand the new horizontal toolbar, with an unchanged Avatar. Case Back to a known adjacent case uses the same restored-endpoint reverse movement and native-scroll handoff as About Back to its source case; already expanded controls remain expanded instead of replaying the forward collapse. Both travel directions scale speed against the same canonical in-flow-slot-to-dock reference arc; the reverse reference must not subtract the dock from itself. Route readiness introduces no double-animation-frame gate. Preserve the existing speed, delay, arc-length lookup, overshoot and finite-tail mechanics. Reduced motion and browser navigation resolve immediately; ordinary Home-avatar/About wheel behavior is retained. Canonical mechanics: [Persistent shell and top-card motion](../../design-system-spec.md#persistent-shell-and-top-card-motion).
- Reduced motion is part of the rendering contract:
  - top-card swaps fall back to static rendering;
  - page-reveal sequence resolves to immediately visible content without animation.
  - home tab content swaps and container-height changes become instant.

- Case overview availability, shared floating neutral panel, inset white media container, collective grid clipping, viewport-directed progressive backdrop with filter-span opacity fade, source policy and modal lifecycle follow [Case media overview](../../design-system-spec.md#case-media-overview). Desktop retains its larger square previews and viewport slot, omits the header and grab, and uses a compact close icon with muted circular backing matching the mobile grab and equal visible edge/container gaps in the gray upper-right corner plus strictly vertical spring translation from above with scale and a quick window-opacity fade on entry and reverse exit. Mobile omits the close control, retains its internal muted grab and first-preview focus, and enters strictly vertically from below the viewport with a short spring tail per [Mobile case and navigation contract](../../design-system-spec.md#mobile-case-and-navigation-contract). The white media container has a soft shadow and fills the available inner height below top-aligned previews; its upper inset is larger than its side/bottom insets and has desktop-specific equal close-surface gaps per the canonical overview section. Both viewports also apply foreground sheet blur-in/out independently of the backdrop fade. Geometry, masks, cutoff, threshold and timing remain canonical in those sections. Scroll lock and focus containment persist through the complete exit; toolbar focus is then restored without author or UA restoration outlines. Subsequent keyboard navigation restores the regular focus indication.

Case navigation presentation: combined outline сохраняет название кейса как первый пункт с переходом наверх, описанием short-разделов без метрик и чипов в прежнем бюджете превью; второй пункт «Подробный кейс» ведёт к разделителю и показывает full-вступление. Изолированный обзор case-media наследует чип «Подробный кейс» слева снизу; article short использует «Быстрый обзор», article full — «Подробный кейс». About не показывает такой чип. Размеры outline-preview сохраняются; его описание явно использует caption-типографику по ДС. Однократный онбординг фиксирует показ при фактическом запуске импульса по канонической ДС. Канонические правила — [Interactive article outline](../../design-system-spec.md#work-article-section-article-section) и [Gallery Lightbox](../../design-system-spec.md#gallery-fullscreen-overlay-gallerylightbox).


## Мобильная адаптация кейсов и навигации

Мобильные отступы кейсов, положение неинтерактивных метрик, плавающая нижняя навигация, высота главной и однократное секундное hover-состояние аватара определены в [ДС — Mobile case and navigation contract](../../design-system-spec.md#mobile-case-and-navigation-contract). Десктопные состояния сохраняются. Флаг аватара хранится только в sessionStorage с fallback в памяти; новых целей аналитики или контентных полей нет.

Уточнение мобильной навигации: нижняя группа центрируется до первого кадра появления. Верхний и нижний ряды обмениваются синхронно, с вертикальным приходом/уходом каждого к собственным слотам. Стопки остаются только для верх→верх; верхний ряд выровнен по surface gutter. Нижние кнопки получают тень и отдельную подложку из ProgressiveBlur и белого градиента. Hover аватара держится одну секунду за сессию. Канонические параметры — [мобильный контракт ДС](../../design-system-spec.md#mobile-case-and-navigation-contract).

Мобильная сетка Home, About и кейсов использует единый page-gutter ДС; верхние кнопки совпадают с ней, медиа сохраняют viewport bleed. Нижняя навигация получает светлый стеклянный pill, раскрытые и компактные кнопки, появление поверхности после завершения движения и отдельный tween подложки без пружины. Верхний ряд появляется движением сверху вниз. Размеры, длительности и поведения каноничны в [мобильном контракте ДС](../../design-system-spec.md#mobile-case-and-navigation-contract).

Последовательность нижней навигации: появление кнопок → полный fade стеклянной оболочки → накопленное уменьшение. Размер compact, боковые поля оболочки и увеличенная нижняя подложка следуют [мобильному контракту ДС](../../design-system-spec.md#mobile-case-and-navigation-contract). Текст вкладок Home совпадает с page gutter через margin-компенсацию внутренних полей кнопки.

Поля светлой оболочки нижней навигации: в раскрытом виде боковые поля сохраняются; в компактном боковые равны вертикальным по мобильному контракту ДС. Отдельные кнопки не имеют тени; материал общего контейнера использует белую полупрозрачную заливку и обводку, верхний внутренний блик и компактные внешние тени по мобильному контракту ДС, без декоративного радиального блика. Исходные скругления, размеры и расположение мобильного контейнера сохраняются.

Заливка, обводка, backdrop blur и тени мобильной стеклянной оболочки определены мобильным контрактом ДС; материал не наследуется от пузыря Home. Исходная геометрия, поведение контейнера и отдельной нижней подложки сохраняются.

Нижний зазор плавающей навигации использует максимум space-sm и safe area, без добавления page gutter. Белая подложка использует цвет по мобильному контракту ДС, плавную многошаговую alpha-кривую и непрозрачное плато у нижнего края. Обычная позиция удерживается через CSS bottom; visualViewport pixel-top остаётся для zoom/клавиатуры. Прежняя последовательность первого появления сохраняется; синхронизация с временной шкалой нативной панели браузера не заявляется. Канонические значения — в мобильном контракте ДС.

Изменение только высоты мобильного окна при движении панели браузера обновляет геометрию, не перезапуская появление кнопок, fade контейнера или compact. Повторный запрос того же visible-state не скрывает заливку. Изменение ширины/breakpoint обрабатывается отдельно. При возвращении из zoom/клавиатуры удаляется inline top, чтобы снова работал CSS bottom. Каноническое правило — мобильный контракт ДС.

Направление мобильного скролла для compact/expand определяется от последней принятой позиции: мелкие смещения накапливаются между кадрами, а не отбрасываются. Порог задаётся мобильным контрактом ДС. Первая последовательность появления и desktop-обработка сохраняются; последующий compact/expand определяется каноническим двухфазным scroll handoff.

После завершения первого появления нижняя навигация использует прямое ведение начальной части перехода скроллом, затем автоматическое монотонное доведение без пружинного хвоста и выхода за конечный размер в обоих направлениях. Если жест завершён до порога, переход возвращается к прежнему устойчивому состоянию; разворот сохраняет текущую геометрию. Порог, соответствие scroll/progress, fallback и отмена определены в [Mobile compact scroll handoff ДС](../../design-system-spec.md#mobile-compact-scroll-handoff). Первое появление и tap-раскрытие сохраняют прежнюю механику.

Дистанция последующего скролла до передачи автоматическому доведению и доля управляемого перехода заданы независимо по каноническому mobile handoff. Верхняя граница blur совпадает с верхом раскрытого стеклянного контейнера, а градиент поднимается выше него на page gutter; compact-фаза не меняет эти опорные размеры. Контейнер не поднимается. Отдельная постоянная iOS-основа и определение платформы для неё удалены. На страницах, кроме Home, один и тот же белый градиент снизу меняет высоту от тонкого состояния без blur до полной подложки при появлении нижней навигации; нижний край остаётся непрозрачным, без перекрёстного затухания двух градиентов. Градиент имеет собственный запас за нижней границей экрана с компенсацией высоты для сохранения верхней границы; размер задан мобильным контрактом ДС, запас blur-слоя не меняется. Высоты и единый тайминг заданы мобильным контрактом ДС. На Home в верхнем состоянии градиент отсутствует. Высота и тень стеклянного контейнера заданы мобильным контрактом ДС. Нативная подложка Safari и page-owned слой не считаются одним механизмом.

Освещение мобильного стеклянного контейнера: усиленная нейтральная тень обозначает контур со всех сторон; её геометрия и нижний вынос не увеличены. Основная компактная тень смещена вниз, верхний внутренний блик сохраняется. Формулы и токены заданы мобильным контрактом ДС; отдельных теней у кнопок нет.
