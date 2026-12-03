import CourseLink from "./CourseLink";
import type { CatalogCourseCard } from "./catalog.service";
import { getInitial } from "@/lib/initials";
import CourseCardMedia from "@/features/shared/components/CourseCardMedia";

const PALETTE = ["#DCD1FF", "#FFD25E", "#B7A3F5", "#ECE6FF"];

function paletteFor(text: string): string {
  let hash = 0;
  for (const ch of text) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[hash % PALETTE.length];
}

function formatLabel(type: string | null): string | null {
  if (!type) return null;
  return type.toLowerCase().startsWith("ind") ? "1-to-1" : type;
}

export default function CatalogCourseCardView({ course }: { course: CatalogCourseCard }) {
  const format = formatLabel(course.type);
  const meta = [format, course.grade, course.duration, course.board, course.language].filter(Boolean);

  return (
    <article className="ccard">
      <CourseLink courseId={course.id} className="ccard-link">
        <CourseCardMedia
          className="cthumb"
          style={{ background: paletteFor(course.title) }}
          thumbnailUrl={course.thumbnailUrl}
          videoUrl={course.introVideoUrl}
          fallback={<span aria-hidden="true">{getInitial(course.title, "L")}</span>}
        />
        <div className="cbody">
          <p className="cteacher">
            {course.teacherName}
            {course.rating != null && course.reviewCount > 0 && (
              <span className="crating" aria-label={`Rated ${course.rating.toFixed(1)} out of 5`}>
                ★ {course.rating.toFixed(1)} ({course.reviewCount})
              </span>
            )}
          </p>
          <h3>{course.title}</h3>
          {meta.length > 0 && <p className="cmeta">{meta.join(" · ")}</p>}
          <div className="crow">
            {course.price != null ? (
              <span className="rate">₹{course.price.toLocaleString("en-IN")} per class</span>
            ) : (
              <span />
            )}
            <span className="cgo">View class</span>
          </div>
        </div>
      </CourseLink>
    </article>
  );
}
