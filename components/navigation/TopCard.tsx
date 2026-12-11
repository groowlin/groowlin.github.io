import Image from "next/image";
import Link from "next/link";
import { PageRevealSequence } from "@/components/motion/PageRevealSequence";
import type { TopCardContent } from "@/lib/content/types";
import styles from "@/components/navigation/top-card.module.css";
import shellStyles from "@/components/shell/site-shell.module.css";

interface TopCardProps {
  card: TopCardContent;
  className?: string;
  showArrow?: boolean;
  hideText?: boolean;
}

type TopCardVisualProps = TopCardProps;

interface TopCardArrowProps {
  className?: string;
  positioned?: boolean;
}

export function getExternalLinkProps(href: string) {
  return /^(?:[a-z][a-z\d+\-.]*:|\/\/)/i.test(href) ? { target: "_blank", rel: "noopener noreferrer" } : {};
}

function TopCardBody({ card, showArrow, hideText }: Pick<TopCardProps, "card" | "showArrow" | "hideText">) {
  return (
    <>
      <span className={styles.row}>
        <span className={[styles.photoWrap, styles.homeIconWrap].join(" ")}>
          <Image
            className={[styles.photo, card.variant === "to-home" ? styles.homeIcon : ""].filter(Boolean).join(" ")}
            src={card.variant === "to-home" ? "/media/top-card/back-36.svg" : card.photo}
            alt={card.title}
            width={36}
            height={36}
            draggable={false}
          />
        </span>

        {!hideText ? <TopCardText card={card} /> : null}
      </span>

      {showArrow ? <TopCardArrow /> : null}
    </>
  );
}

function TopCardText({ card }: Pick<TopCardProps, "card">) {
  return (
    <span className={styles.text}>
      <span className={styles.title}>{card.title}</span>

      <span className={styles.subtitleRow}>
        <span className={styles.subtitle}>{card.subtitle}</span>

        {card.variant !== "to-profile" && card.icons.length > 0 ? (
          <span className={styles.icons} aria-hidden="true">
            {card.icons.map((iconPath, index) => (
              <Image key={`${iconPath}-${index}`} className={styles.icon} src={iconPath} alt="" width={18} height={18} draggable={false} />
            ))}
          </span>
        ) : null}
      </span>
    </span>
  );
}

export function TopCardDetails({ card, className }: Pick<TopCardProps, "card" | "className">) {
  if (card.variant === "to-home") return null;

  return (
    <PageRevealSequence className={[styles.details, className].filter(Boolean).join(" ")}>
      <div data-page-reveal="">
        {card.variant === "to-profile" ? (
          <div className={shellStyles.headerText}>
            <span className={styles.title}>{card.title}</span>
            <span className={shellStyles.subtitleWorkMeta}>{card.subtitle}</span>
          </div>
        ) : <TopCardText card={card} />}
      </div>
    </PageRevealSequence>
  );
}

export function TopCardAvatarHover({ card }: Pick<TopCardProps, "card">) {
  if (card.variant !== "to-profile") return null;

  return (
    <div className={styles.avatarHover} data-avatar-hover="" aria-hidden="true">
      {card.icons.map((iconPath, index) => (
        <span key={`${iconPath}-${index}`} className={styles.avatarOrbitIcon}>
          <Image className={[styles.icon, styles.avatarOrbitWave].join(" ")} src={iconPath} alt="" width={18} height={18} draggable={false} />
        </span>
      ))}
    </div>
  );
}

export function TopCardArrow({ className, positioned = true }: TopCardArrowProps) {
  return (
    <span
      className={[styles.arrowGlyph, positioned ? styles.arrow : "", className].filter(Boolean).join(" ")}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" fill="none" focusable="false">
        <path
          d="M9 6L15 12L9 18"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

export function TopCardVisual({ card, className, showArrow = true, hideText = false }: TopCardVisualProps) {
  return (
    <div className={[styles.card, styles.visualCard, className].filter(Boolean).join(" ")} aria-hidden="true">
      <TopCardBody card={card} showArrow={showArrow} hideText={hideText} />
    </div>
  );
}

export function TopCard({ card, className, showArrow = false, hideText = false }: TopCardProps) {
  return (
    <Link
      href={card.link}
      scroll={false}
      className={[styles.card, className].filter(Boolean).join(" ")}
      data-top-card-variant={card.variant}
      aria-label={hideText ? `${card.title}: ${card.subtitle}` : undefined}
      {...getExternalLinkProps(card.link)}
    >
      <TopCardBody card={card} showArrow={showArrow} hideText={hideText} />
    </Link>
  );
}
