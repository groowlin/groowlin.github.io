"use client";

import { useLayoutEffect, useState } from "react";
import { WorkGalleryAvailabilityProvider, useWorkGalleryAvailability } from "@/components/media/WorkGalleryAvailability";
import { RoundButton, RoundLink } from "@/components/navigation/RoundButton";
import contactStyles from "@/app/about/about-contact-chips.module.css";
import { AnimatedTopCard } from "@/components/navigation/AnimatedTopCard";
import { ScrollDockTopCard } from "@/components/navigation/ScrollDockTopCard";
import { TopCardDetails } from "@/components/navigation/TopCard";
import { getTopCardForPathname } from "@/components/navigation/top-card-routing";
import { useNavigationLifecycle } from "@/components/navigation/NavigationLifecycleProvider";
import { BottomPaddingController } from "@/components/shell/BottomPaddingController";
import type { TopCardContent, TopCardVariant } from "@/lib/content/types";
import styles from "@/components/shell/site-shell.module.css";

interface PersistentSiteFrameProps {
  children: React.ReactNode;
  topCards: Record<TopCardVariant, TopCardContent>;
  workSlugs: string[];
}

export function PersistentSiteFrame(props: PersistentSiteFrameProps) {
  return <WorkGalleryAvailabilityProvider><PersistentSiteFrameContent {...props} /></WorkGalleryAvailabilityProvider>;
}

function PersistentSiteFrameContent({ children, topCards, workSlugs }: PersistentSiteFrameProps) {
  const { routes } = useWorkGalleryAvailability();
  const { registerContentRoot, routeKey, previousHref, subscribeBrowserNavigation } = useNavigationLifecycle();
  const [aboutOrigin, setAboutOrigin] = useState<string | null>(null);
  useLayoutEffect(() => subscribeBrowserNavigation(() => setAboutOrigin(null)), [subscribeBrowserNavigation]);
  useLayoutEffect(() => {
    if (routeKey.replace(/\/+$/, "") !== "/about") setAboutOrigin(null);
  }, [routeKey]);
  const card = getTopCardForPathname(routeKey, topCards, workSlugs);
  const isAboutPage = routeKey.replace(/\/+$/, "") === "/about";
  const isNotFoundPage = card.variant === "default";
  const isWorkPage = workSlugs.some((slug) => routeKey.replace(/\/+$/, "") === `/work/${slug}`);
  const caseBackHref = isWorkPage && workSlugs.some((slug) => previousHref === `/work/${slug}`) ? previousHref : null;
  const backHref = routeKey.replace(/\/+$/, "") === "/about" ? aboutOrigin : caseBackHref;
  useLayoutEffect(() => {
    const onNavigationStart = (event: Event) => {
      const target = (event as CustomEvent<{ href: string }>).detail.href;
      if (isWorkPage && target === "/about") setAboutOrigin(routeKey);
    };
    window.addEventListener("app:navigation-start", onNavigationStart);
    return () => window.removeEventListener("app:navigation-start", onNavigationStart);
  }, [isWorkPage, routeKey]);
  const toolbar = (bottom = false) => (
    <div className={styles.caseToolbar}>
              <div className={styles.backStackSlot} data-dock-anchor="" data-case-back="">
                <AnimatedTopCard topCards={topCards} workSlugs={workSlugs} fixedCard={backHref ? { ...topCards["to-home"], link: backHref, title: "Назад к кейсу", subtitle: "" } : topCards["to-home"]} className={styles.topCard} />
              </div>
              <div className={styles.galleryOrbit} data-gallery-orbit="">
                <div className={styles.galleryExit} data-gallery-exit-wrapper="">
                <RoundButton label="Галерея" icon="/media/top-card/gallery-36.svg" onClick={(event) => {
                  const article = event.currentTarget.closest("main")?.querySelector("article") ?? document.querySelector("[data-page-main] article");
                  article?.dispatchEvent(new CustomEvent("work-gallery-open", { bubbles: true, detail: { source: event.currentTarget, clientX: event.clientX, clientY: event.clientY } }));
                }} />
                </div>
              </div>
              <div className={styles.avatarStackSlot} data-avatar-orbit="">
                <AnimatedTopCard topCards={topCards} workSlugs={workSlugs} fixedCard={bottom ? (isWorkPage ? topCards["to-profile"] : card) : isNotFoundPage ? topCards["to-home"] : undefined} keepWorkAvatar={!bottom} aboutBackHref={aboutOrigin ?? undefined} className={styles.topCard} />
              </div>
              <nav className={contactStyles.contacts} aria-label="Контакты" data-contact-navigation="">
                <div data-contact-orbit=""><RoundLink label="Телеграм" href="https://t.me/groowlin" icon="/media/about/telegram.svg" className={contactStyles.button} /></div>
                <div data-contact-orbit=""><RoundLink label="Почта" href="mailto:abarakosina@gmail.com" icon="/media/about/gmail.svg" className={contactStyles.button} /></div>
                <div data-contact-orbit=""><RoundLink label="Гитхаб" href="https://github.com/groowlin" icon="/media/about/github.svg" className={contactStyles.button} /></div>
              </nav>
            </div>
  );
  return (
    <main className={styles.main} data-page-main="" data-work-page={isWorkPage} data-home-page={routeKey.replace(/\/+$/, "") === ""} onClickCapture={(event) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !(event.target instanceof Element)) return;
      const link = event.target.closest<HTMLAnchorElement>("a[href]");
      if (!link) return;
      const target = new URL(link.href, window.location.href);
      if (target.origin !== window.location.origin) return;
      if (isWorkPage && link.closest("[data-avatar-orbit]") && target.pathname.replace(/\/+$/, "") === "/about") setAboutOrigin(routeKey);
      else if (routeKey.replace(/\/+$/, "") !== "/about") setAboutOrigin(null);
    }}>
      <div className={styles.inner}>
        <div ref={registerContentRoot} className={styles.pageStack}>
          <ScrollDockTopCard mobileChildren={toolbar(true)} routeKey={routeKey} isWorkPage={isWorkPage} isAboutPage={isAboutPage} showContacts={isAboutPage || isNotFoundPage} aboutFromCase={isAboutPage && Boolean(aboutOrigin)} hasGallery={routes.get(routeKey.replace(/\/+$/, ""))}>
            {toolbar()}
          </ScrollDockTopCard>
          <div id="work-short-mode-toolbar" className={styles.workShortModeToolbar} />
          {!isNotFoundPage ? <TopCardDetails card={card} className={styles.topCardDetails} /> : null}
          {children}
          <div aria-hidden="true" data-page-content-end="" />
        </div>
      </div>
      <BottomPaddingController />
    </main>
  );
}
