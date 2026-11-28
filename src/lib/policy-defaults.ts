import type { Lang } from "@/lib/i18n";

export type PolicyId = "shipping" | "returns" | "privacy" | "terms";
export type PolicySection = { heading: string; body: string };

/** Draft templates: review them for Glova's actual practices and applicable law before publication. */
export const POLICY_DEFAULTS: Record<PolicyId, Record<Lang, readonly PolicySection[]>> = {
  shipping: {
    en: [
      {
        heading: "Delivery within the UAE",
        body: "Glova Cosmetics L.L.C arranges delivery from Dubai within the UAE, subject to stock and delivery coverage. Please provide a complete address and contact number with your order request.",
      },
      {
        heading: "Delivery fees and timing",
        body: "Charges and estimated delivery times depend on your location, order size and courier availability. Our team will confirm the details before the order is finalised or dispatched.",
      },
      {
        heading: "Updates and wholesale orders",
        body: "If you have a question about a delivery or an unavailable item, contact us using the details in the footer. Delivery for wholesale and bulk orders is arranged separately with our team.",
      },
    ],
    ar: [
      {
        heading: "التوصيل داخل الإمارات",
        body: "ترتّب شركة غلوفا كوزمتكس ذ.م.م التوصيل من دبي داخل دولة الإمارات، حسب توفر المنتجات ونطاق التوصيل. يُرجى تقديم عنوان كامل ورقم للتواصل عند إرسال طلبك.",
      },
      {
        heading: "رسوم التوصيل ومدته",
        body: "تعتمد الرسوم والمدة التقديرية على موقعك وحجم الطلب وتوفر شركة التوصيل. سيؤكد فريقنا التفاصيل قبل إتمام الطلب أو شحنه.",
      },
      {
        heading: "متابعة التوصيل وطلبات الجملة",
        body: "إذا كان لديك استفسار عن التوصيل أو عن منتج غير متوفر، تواصل معنا باستخدام التفاصيل الموجودة في تذييل الموقع. تُرتّب طلبات الجملة والكميات الكبيرة بشكل منفصل مع فريقنا.",
      },
    ],
  },
  returns: {
    en: [
      {
        heading: "Requesting a return or exchange",
        body: "Contact Glova Cosmetics L.L.C with your order details and the reason for your request. Please retain the product and its packaging while our team reviews the issue.",
      },
      {
        heading: "Product condition",
        body: "For hygiene reasons, a change-of-mind return may depend on the item being unused, unopened and in its original packaging. We will confirm the applicable conditions before you send an item back.",
      },
      {
        heading: "Damaged, incorrect or defective items",
        body: "Please contact us promptly if an item arrives damaged, incorrect or defective. Include your order details and photographs where possible so we can review the issue and arrange an appropriate remedy under applicable UAE consumer law.",
      },
      {
        heading: "Refunds and consumer rights",
        body: "Any approved refund, replacement or return-shipping arrangements will be confirmed with you. Nothing in this policy limits your rights under applicable UAE consumer protection law.",
      },
    ],
    ar: [
      {
        heading: "طلب إرجاع أو استبدال",
        body: "تواصل مع غلوفا كوزمتكس ذ.م.م مع تفاصيل طلبك وسبب الاستفسار. يُرجى الاحتفاظ بالمنتج وعبوته أثناء مراجعة فريقنا للطلب.",
      },
      {
        heading: "حالة المنتج",
        body: "لدواعي النظافة، قد تعتمد أهلية الإرجاع عند تغيير الرأي على كون المنتج غير مستخدم وغير مفتوح وفي عبوته الأصلية. سنؤكد الشروط المطبقة قبل إعادة أي منتج.",
      },
      {
        heading: "المنتجات التالفة أو الخاطئة أو المعيبة",
        body: "إذا وصلك منتج تالف أو خاطئ أو معيب، يُرجى التواصل معنا في أقرب وقت مع تفاصيل الطلب والصور إن أمكن، حتى نراجع الحالة ونرتب المعالجة المناسبة وفقاً لقوانين حماية المستهلك الإماراتية المطبقة.",
      },
      {
        heading: "استرداد المبلغ وحقوق المستهلك",
        body: "سنؤكد معك تفاصيل أي استرداد مبلغ أو استبدال أو ترتيب لشحن المنتج المعاد بعد الموافقة. لا تحد هذه السياسة من حقوقك بموجب قوانين حماية المستهلك المطبقة في الإمارات.",
      },
    ],
  },
  privacy: {
    en: [
      {
        heading: "Information you provide",
        body: "When you contact us, send an order request or subscribe, you may provide your name, email address, phone number, delivery address and details of your enquiry or order.",
      },
      {
        heading: "How information is used",
        body: "We use this information to respond to enquiries, process requests, support customers and send updates you have chosen to receive, subject to applicable consent requirements. You may contact us to unsubscribe or withdraw consent.",
      },
      {
        heading: "Service providers and retention",
        body: "Information may be shared with service providers, such as hosting or delivery partners, when needed to operate the service or fulfil a request, and when required by law. We take reasonable steps to protect it and retain it for operational and legal purposes.",
      },
      {
        heading: "Your choices and browser storage",
        body: "You may contact us to request access, correction or deletion of your information, subject to applicable law. Your language preference, saved products and shopping bag may be stored in your browser and can be cleared through its settings.",
      },
      {
        heading: "Contact",
        body: "For privacy questions, contact Glova Cosmetics L.L.C using the email address shown in the website footer.",
      },
    ],
    ar: [
      {
        heading: "المعلومات التي تقدمها",
        body: "عند التواصل معنا أو إرسال طلب شراء أو الاشتراك، قد تقدم اسمك وبريدك الإلكتروني ورقم هاتفك وعنوان التوصيل وتفاصيل استفسارك أو طلبك.",
      },
      {
        heading: "كيفية استخدام المعلومات",
        body: "نستخدم هذه المعلومات للرد على الاستفسارات ومعالجة الطلبات ودعم العملاء وإرسال التحديثات التي اخترت تلقيها، وفقاً لمتطلبات الموافقة المطبقة. يمكنك التواصل معنا لإلغاء الاشتراك أو سحب الموافقة.",
      },
      {
        heading: "مقدمو الخدمات والاحتفاظ بالمعلومات",
        body: "قد نشارك المعلومات مع مقدمي الخدمات، مثل شركاء الاستضافة أو التوصيل، عند الحاجة لتشغيل الخدمة أو تنفيذ الطلب، وعندما يقتضي القانون ذلك. نتخذ خطوات معقولة لحمايتها ونحتفظ بها للأغراض التشغيلية والقانونية.",
      },
      {
        heading: "خياراتك وتخزين المتصفح",
        body: "يمكنك التواصل معنا لطلب الوصول إلى معلوماتك أو تصحيحها أو حذفها، وفقاً للقانون المطبق. قد تُحفظ تفضيلات اللغة والمنتجات المحفوظة وسلة التسوق في متصفحك، ويمكنك مسحها من إعداداته.",
      },
      {
        heading: "التواصل",
        body: "لاستفسارات الخصوصية، تواصل مع غلوفا كوزمتكس ذ.م.م عبر البريد الإلكتروني الظاهر في تذييل الموقع.",
      },
    ],
  },
  terms: {
    en: [
      {
        heading: "About this website",
        body: "This website is operated by Glova Cosmetics L.L.C in Dubai, UAE. It provides information about Korean beauty products and lets visitors contact us about retail and wholesale enquiries.",
      },
      {
        heading: "Product information",
        body: "Descriptions, availability and other details are provided for general information and may change. Read the product packaging and directions before use, and consult a qualified professional if you have concerns.",
      },
      {
        heading: "Enquiries and orders",
        body: "An enquiry or order request does not by itself confirm a purchase. Pricing, stock, delivery and any payment arrangements are confirmed with our team before an order is finalised.",
      },
      {
        heading: "Brands and website content",
        body: "Brand names and logos belong to their respective owners and are used to identify products. Please do not misuse website content or submit false or harmful information.",
      },
      {
        heading: "Applicable rights",
        body: "These terms are subject to applicable UAE laws and do not limit consumer rights. For questions, contact Glova using the details in the footer.",
      },
    ],
    ar: [
      {
        heading: "عن هذا الموقع",
        body: "تدير غلوفا كوزمتكس ذ.م.م هذا الموقع في دبي، الإمارات العربية المتحدة. يقدم الموقع معلومات عن منتجات الجمال الكورية ويتيح للزوار التواصل معنا بشأن استفسارات التجزئة والجملة.",
      },
      {
        heading: "معلومات المنتجات",
        body: "تُقدم الأوصاف والتوفر والتفاصيل الأخرى للمعلومات العامة وقد تتغير. يُرجى قراءة عبوة المنتج وتعليمات الاستخدام، واستشارة مختص مؤهل عند وجود أي مخاوف.",
      },
      {
        heading: "الاستفسارات والطلبات",
        body: "لا يُعد الاستفسار أو إرسال طلب شراء تأكيداً للشراء بحد ذاته. يؤكد فريقنا السعر والتوفر والتوصيل وأي ترتيبات للدفع قبل إتمام الطلب.",
      },
      {
        heading: "العلامات ومحتوى الموقع",
        body: "أسماء العلامات وشعاراتها مملوكة لأصحابها وتُستخدم للتعريف بالمنتجات. يُرجى عدم إساءة استخدام محتوى الموقع أو إرسال معلومات خاطئة أو ضارة.",
      },
      {
        heading: "الحقوق المطبقة",
        body: "تخضع هذه الشروط لقوانين دولة الإمارات المطبقة ولا تحد من حقوق المستهلك. للاستفسارات، تواصل مع غلوفا عبر التفاصيل الموجودة في تذييل الموقع.",
      },
    ],
  },
};

/** Plain-text version for the existing editable settings fields. */
export function defaultPolicyText(id: PolicyId, lang: Lang): string {
  return POLICY_DEFAULTS[id][lang].map(({ heading, body }) => `${heading}\n${body}`).join("\n\n");
}

export type ResolvedPolicy =
  | { kind: "default"; sections: readonly PolicySection[] }
  | { kind: "custom"; paragraphs: string[] };

/** Resolve each language separately; blank, missing, null or whitespace values use its own fallback. */
export function resolvePolicyText(value: unknown, id: PolicyId, lang: Lang): ResolvedPolicy {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text.replace(/[\s\u200B-\u200D\uFEFF]/g, "") || text === defaultPolicyText(id, lang)) {
    return { kind: "default", sections: POLICY_DEFAULTS[id][lang] };
  }
  return {
    kind: "custom",
    paragraphs: text.split(/\r?\n\s*\r?\n/).map((paragraph) => paragraph.trim()).filter(Boolean),
  };
}
