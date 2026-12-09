// Política de privacidad pública (/privacidad), enlazada desde la pantalla de consentimiento del link. Describe lo que
// Nexo hace de verdad hoy: un prototipo académico, no un servicio en operación con personas reales.
const CONTACT_EMAIL = "contacto@ejemplo.cl";
const UPDATED_AT = "6 de diciembre de 2026";

const sections = [
  ["Qué es Nexo", "Nexo es un prototipo desarrollado como proyecto de título para ordenar la recepción de documentos de incorporación de personal de la empresa. Esta versión se usa para demostraciones académicas; no es un servicio comercial."],
  ["Qué datos se tratan", "Nombre, RUT, correo electrónico y teléfono de la persona postulante; los documentos que ella sube (por ejemplo, cédula de identidad o certificados) y lo que el sistema lee de ellos (nombre, RUT y fecha de emisión); el cargo al que postula y el registro de cada acción sobre su solicitud. De las personas de Reclutamiento: nombre, correo y sesión de acceso."],
  ["Para qué se usan", "Solo para gestionar la solicitud de documentos de ingreso: enviar el enlace personal, revisar que cada documento corresponda a lo pedido y que pertenezca a la persona, y que Reclutamiento decida. No se usan para publicidad ni se entregan a terceros con otros fines."],
  ["Base legal: tu autorización", "La Ley 19.628 sobre protección de la vida privada exige la autorización informada de la persona para tratar sus datos (artículo 4). Nexo la pide en la primera pantalla del enlace, con dos casillas: el tratamiento de los datos con fines de selección e incorporación laboral, y la lectura automática de los documentos. Sin ambas no se pueden subir archivos. Se guarda la fecha, la hora y la versión de este texto como prueba de la autorización. Puedes retirarla cuando quieras escribiendo al contacto de abajo."],
  ["Lectura automática y decisión humana", "Un sistema de inteligencia artificial lee cada documento para comprobar tipo, legibilidad, identidad y vigencia, y puede pedir que reemplaces un archivo que no corresponde. No aprueba ni rechaza ingresos: la decisión final siempre la toma una persona de Reclutamiento."],
  ["Con quién se comparten", "Con los proveedores que hacen funcionar el servicio, cada uno solo para su parte: Vercel (sitio web), Render (servidor y archivos), Neon (base de datos), Google (correo con el enlace y planilla de seguimiento para Reclutamiento, sin RUT ni documentos) y Anthropic (lectura automática de los documentos subidos)."],
  ["Cuánto tiempo se guardan", "Mientras dure el proceso de ingreso y la demostración. Los datos de prueba se eliminan al terminar cada presentación."],
  ["Tus derechos", "Puedes pedir información sobre tus datos, su modificación, su eliminación o su bloqueo (artículo 12 de la Ley 19.628), escribiendo al correo de contacto. La solicitud se responde y, si corresponde, los datos se eliminan de la base, de los archivos y de la planilla."],
  ["Nueva ley de datos personales", "La Ley 21.719, que modifica la Ley 19.628 y crea la Agencia de Protección de Datos Personales, rige desde el 15 de octubre de 2027 (fecha fijada por la Ley 21.855). Nexo ya pide una autorización específica, informada y que se puede probar, como exige esa ley."],
];

export default function PrivacyPolicy() {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10">
      <article className="mx-auto max-w-2xl rounded-card border border-slate-200 bg-white p-6 shadow-hairline sm:p-10">
        <h1 className="text-2xl font-semibold tracking-tight text-nexo-ink">Política de privacidad de Nexo</h1>
        <p className="mt-2 text-sm text-slate-500">Última actualización: {UPDATED_AT}</p>
        {sections.map(([title, text]) => (
          <section key={title} className="mt-7">
            <h2 className="text-base font-semibold text-nexo-ink">{title}</h2>
            <p className="mt-2 text-sm leading-6 text-slate-700">{text}</p>
          </section>
        ))}
        <section className="mt-7">
          <h2 className="text-base font-semibold text-nexo-ink">Contacto</h2>
          <p className="mt-2 text-sm leading-6 text-slate-700">Responsable del prototipo: José Alcántara. Correo: <a className="font-medium text-teal-700 underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a></p>
        </section>
      </article>
    </main>
  );
}
