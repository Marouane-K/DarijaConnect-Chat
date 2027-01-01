import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from './i18n';
import { Footer, Topbar } from './ui';

interface Part {
  title: string;
  text?: string[];
  list?: string[];
}

const FR: Part[] = [
  { title: 'Sans compte', text: ['Aucune question ni réponse n’est enregistrée. La discussion disparaît quand vous fermez la page.'] },
  {
    title: 'Avec un compte',
    text: [
      'Nous gardons votre adresse email, votre choix de recevoir ou non nos nouvelles, et vos discussions, qu’elles viennent du chat ou de la mascotte. Ni photo, ni publicité.',
      'Votre mot de passe n’est jamais gardé tel quel : nous gardons une empreinte qui permet de le vérifier, pas de le relire. Si vous entrez avec Google, il n’y en a pas besoin. Nous gardons aussi la langue choisie pour vos emails.',
      'Vous pouvez ajouter votre nom, votre téléphone et votre adresse. C’est facultatif : ces informations sont chiffrées, ne servent pas au chat et ne sont jamais envoyées à un fournisseur d’IA.',
      'Les administrateurs voient votre email, votre nom, la date d’inscription et votre dernière visite, pour gérer les comptes. Ils ne voient ni votre téléphone, ni votre adresse, ni vos discussions.',
      'Un cookie garde votre connexion et un autre reconnaît ce navigateur, pour vous prévenir par email d’une connexion depuis un appareil inconnu.',
      'Vercel, qui héberge le site, compte les visites et mesure la vitesse des pages, sans cookie : page ouverte, site d’où vous venez, type d’appareil, navigateur, connexion et pays. Ni votre nom, ni votre email, ni vos questions n’en font partie.',
      'Si vous avez un compte, les nouvelles sont envoyées seulement si vous les demandez. Sans compte, vous pouvez recevoir une invitation de notre équipe : votre adresse n’est pas gardée dans la base. Chaque message a un lien pour refuser les suivants ; nous gardons alors une empreinte de l’adresse, pas l’adresse. Nos emails passent par Gmail. Un message envoyé par le formulaire de contact arrive dans notre boîte email et n’entre pas dans la base.',
      'Les discussions sont chiffrées avant d’entrer dans la base et l’application ne les montre qu’à votre compte. La clé est sur notre serveur : ce n’est donc pas un chiffrement de bout en bout.',
    ],
  },
  { title: 'Contre les abus', text: ['Quand vous demandez un code ou nous écrivez, nous comptons les envois par connexion et par adresse email. Ces compteurs gardent des empreintes, jamais les adresses. Ils ne servent plus après un jour, puis sont effacés.'] },
  { title: 'Dans ce navigateur', text: ['La langue, le mode clair ou sombre et les réglages de la mascotte restent dans votre navigateur. Ils ne nous sont pas envoyés.'] },
  {
    title: 'Ce qui sort de l’application',
    list: [
      'Votre question est envoyée à un fournisseur d’IA pour rédiger la réponse. Le nom du modèle utilisé est écrit sous la réponse. Avec les offres gratuites, le fournisseur (par exemple Google) peut utiliser ce contenu pour améliorer ses services.',
      'La dictée passe par le service vocal de votre navigateur (Google ou Microsoft), ou par Google si votre navigateur n’en a pas.',
      'La lecture à voix haute envoie le texte de la réponse à Google ou à Microsoft depuis notre serveur, ou utilise la voix de votre navigateur. Nous ne gardons ni le texte lu, ni le son.',
      'Les numéros de CIN et les longues suites de chiffres écrits dans une question sont masqués avant l’envoi. Ce filtre peut se tromper, et il ne s’applique pas à la voix.',
    ],
  },
  { title: 'Supprimer', text: ['Dans « Mon compte », vous pouvez vider vos informations, effacer votre historique ou votre compte. L’effacement est immédiat dans l’application.'] },
];

const AR: Part[] = [
  { title: 'بلا حساب', text: ['ما كيتسجل حتى سؤال ولا جواب. المحادثة كتمشي ملي كتسد الصفحة.'] },
  {
    title: 'بالحساب',
    text: [
      'كنحتافظو بالإيميل ديالك، واش بغيتي تتوصل بالجديد ولا لا، والمحادثات ديالك، سواء من الشات ولا من بلارج. لا تصاور، لا إشهار.',
      'المودباس ديالك عمرو ما كيتسجل كيف هو: كنحتافظو غير ببصمة كتخلينا نتأكدو منو، ماشي نقراوه. إلا دخلتي ب Google، ما محتاجوش. وكنحتافظو حتى باللغة اللي ختاريتي للإيميلات.',
      'تقدر تزيد السمية والتيليفون والعنوان. هادشي اختياري: كيتشفر، ما كيستعملوش الشات، وعمرو ما كيمشي لشي شركة ديال الذكاء الاصطناعي.',
      'المسؤولين كيشوفو الإيميل، السمية، نهار التسجيل وآخر زيارة، باش يسيرو الحسابات. ما كيشوفوش التيليفون، ولا العنوان، ولا المحادثات.',
      'كاين كوكي كيخلي الحساب محلول، وواحد آخر كيعرف هاد المتصفح، باش نعلموك بالإيميل إلا دخل شي حد من جهاز ما معروفش.',
      'Vercel، اللي كيستضيف الموقع، كيحسب الزيارات وكيقيس السرعة ديال الصفحات، بلا كوكيز: الصفحة اللي تحلات، الموقع اللي جيتي منو، نوع الجهاز، المتصفح، الكونيكسيون والبلاد. لا سميتك، لا الإيميل ديالك، لا الأسئلة ديالك ما كاينين فيها.',
      'إلا عندك حساب، الجديد كيتصيفط غير إلا طلبتيه. وإلا ما عندكش حساب، يقدر الفريق ديالنا يصيفط ليك دعوة: الإيميل ديالك ما كيتسجلش فقاعدة البيانات. كل ميساج فيه رابط باش تحبس، وديك الساعة كنحتافظو غير ببصمة ديال الإيميل، ماشي بالإيميل. الإيميلات ديالنا كيدوزو من Gmail. الميساج اللي كتصيفط من صفحة التواصل كيوصل للإيميل ديالنا وما كيدخلش لقاعدة البيانات.',
      'المحادثات كيتشفرو قبل ما يتسجلو، والتطبيق كيوريهم غير للحساب ديالك. المفتاح كاين فالسيرفور ديالنا، يعني ماشي تشفير من الطرف للطرف.',
    ],
  },
  { title: 'ضد الاستعمال الخايب', text: ['ملي كتطلب كود ولا كتكتب لينا، كنحسبو شحال من مرة تصيفط من نفس الكونيكسيون ولنفس الإيميل. كنحتافظو غير ببصمات، ماشي بالعناوين. من بعد نهار ما كيبقاوش خدامين، وكيتمسحو.'] },
  { title: 'فهاد المتصفح', text: ['اللغة، الوضع النهاري ولا الليلي، والاختيارات ديال بلارج كيبقاو فالمتصفح ديالك. ما كيتصيفطوش لينا.'] },
  {
    title: 'شنو كيخرج من التطبيق',
    list: [
      'السؤال ديالك كيمشي لشركة ديال الذكاء الاصطناعي باش يتكتب الجواب. السمية ديال الموديل مكتوبة تحت الجواب. فالعروض المجانية، الشركة (بحال Google) تقدر تستعمل هاد المحتوى باش تحسن الخدمات ديالها.',
      'الإملاء بالصوت كيدوز من المتصفح ديالك (Google ولا Microsoft)، ولا من Google إلا المتصفح ما فيهش هاد الخدمة.',
      'القراية بالصوت كتصيفط نص الجواب ل Google ولا Microsoft من السيرفور ديالنا، ولا كتستعمل صوت المتصفح. ما كنحتافظو لا بالنص لا بالصوت.',
      'أرقام لاكارط والأرقام الطوال اللي مكتوبين فالسؤال كيتخباو قبل ما يتصيفطو. هاد الفلتر يقدر يغلط، وما كيخدمش على الصوت.',
    ],
  },
  { title: 'المسح', text: ['من «حسابي»، تقدر تمسح المعلومات، المحادثات ولا الحساب كامل. المسح كيكون فالبلاصة.'] },
];

const EN: Part[] = [
  { title: 'Without an account', text: ['No question or answer is saved. The chat disappears when you close the page.'] },
  {
    title: 'With an account',
    text: [
      'We keep your email address, whether you want our updates, and your chats, both from the chat page and from the mascot. No photo, no advertising.',
      'Your password is never kept as is: we keep a fingerprint that lets us check it, not read it. If you sign in with Google, you don’t need one. We also keep the language you chose for your emails.',
      'You can add your name, phone and address. This is optional: these details are encrypted, are not used by the chat and are never sent to an AI provider.',
      'Administrators see your email, name, sign-up date and last visit, to manage accounts. They cannot see your phone, address or chats.',
      'One cookie keeps you signed in and another recognises this browser, so we can email you when someone signs in from an unknown device.',
      'Vercel, which hosts the site, counts visits and measures page speed, without cookies: page opened, site you came from, device type, browser, connection and country. Your name, email and questions are never part of it.',
      'If you have an account, updates are sent only if you ask for them. Without an account, you may get an invitation from our team: your address is not kept in the database. Every message has a link to refuse further ones; we then keep a fingerprint of the address, not the address. Our emails go through Gmail. A message sent from the contact form arrives in our mailbox and is not stored in the database.',
      'Chats are encrypted before they enter the database, and the app shows them only to your account. The key is on our server, so this is not end-to-end encryption.',
    ],
  },
  { title: 'Against abuse', text: ['When you ask for a code or write to us, we count messages per connection and per email address. These counters keep fingerprints, never the addresses. They stop being used after one day, then are deleted.'] },
  { title: 'In this browser', text: ['Your language, light or dark mode and mascot settings stay in your browser. They are not sent to us.'] },
  {
    title: 'What leaves the app',
    list: [
      'Your question is sent to an AI provider to write the answer. The model’s name is shown under the answer. With free plans, the provider (Google, for example) may use this content to improve its services.',
      'Dictation goes through your browser’s speech service (Google or Microsoft), or through Google if your browser has none.',
      'Reading aloud sends the text of the answer to Google or Microsoft from our server, or uses your browser’s voice. We keep neither the text nor the sound.',
      'ID numbers and long digit sequences typed in a question are hidden before sending. This filter can make mistakes, and it does not apply to speech.',
    ],
  },
  { title: 'Deleting', text: ['In “My account” you can clear your details, your history or your whole account. Deletion takes effect in the app straight away.'] },
];

const MSA: Part[] = [
  { title: 'من دون حساب', text: ['لا يُحفظ أي سؤال ولا أي جواب. تختفي المحادثة عند إغلاق الصفحة.'] },
  {
    title: 'مع حساب',
    text: [
      'نحتفظ ببريدك الإلكتروني، وباختيارك تلقي مستجداتنا أو عدمه، وبمحادثاتك، سواء كانت من صفحة المحادثة أو مع بلارج. لا صور ولا إشهار.',
      'لا تُحفظ كلمة مرورك كما هي أبدًا: نحتفظ ببصمة تسمح بالتحقق منها، لا بقراءتها. وإذا دخلت عبر Google، فلست بحاجة إلى كلمة مرور. نحتفظ أيضًا باللغة التي اخترتها لرسائلك الإلكترونية.',
      'يمكنك إضافة اسمك وهاتفك وعنوانك. هذا اختياري: تُشفَّر هذه المعلومات، ولا تستعملها المحادثة، ولا تُرسل أبدًا إلى أي مزود للذكاء الاصطناعي.',
      'يرى المسؤولون بريدك الإلكتروني واسمك وتاريخ تسجيلك وآخر زيارة لك، من أجل تدبير الحسابات. ولا يرون هاتفك ولا عنوانك ولا محادثاتك.',
      'يحافظ ملف تعريف ارتباط (كوكي) على تسجيل دخولك، ويتعرف آخر على هذا المتصفح، لننبهك بالبريد الإلكتروني عند الدخول من جهاز غير معروف.',
      'تحصي Vercel، التي تستضيف الموقع، الزيارات وتقيس سرعة الصفحات، دون ملفات تعريف الارتباط: الصفحة المفتوحة، والموقع الذي أتيت منه، ونوع الجهاز، والمتصفح، والاتصال، والبلد. ولا يشمل ذلك اسمك ولا بريدك الإلكتروني ولا أسئلتك.',
      'إذا كان لديك حساب، فلا تُرسل المستجدات إلا إذا طلبتها. وإن لم يكن لديك حساب، فقد تصلك دعوة من فريقنا: لا يُحفظ عنوانك في قاعدة البيانات. في كل رسالة رابط لرفض الرسائل التالية، وعندها نحتفظ ببصمة العنوان فقط، لا بالعنوان نفسه. تمر رسائلنا عبر Gmail. أما الرسالة المرسلة من صفحة الاتصال فتصل إلى بريدنا ولا تدخل قاعدة البيانات.',
      'تُشفَّر المحادثات قبل دخولها قاعدة البيانات، ولا يعرضها التطبيق إلا لحسابك. المفتاح موجود على خادمنا، فهو إذن ليس تشفيرًا من طرف إلى طرف.',
    ],
  },
  { title: 'ضد إساءة الاستعمال', text: ['عندما تطلب رمزًا أو تراسلنا، نحسب عدد الرسائل لكل اتصال ولكل بريد إلكتروني. لا تحتفظ هذه العدادات إلا ببصمات، لا بالعناوين. يتوقف استعمالها بعد يوم ثم تُمسح.'] },
  { title: 'في هذا المتصفح', text: ['تبقى اللغة والوضع النهاري أو الليلي وإعدادات بلارج في متصفحك، ولا تُرسل إلينا.'] },
  {
    title: 'ما يخرج من التطبيق',
    list: [
      'يُرسل سؤالك إلى مزود للذكاء الاصطناعي لصياغة الجواب. اسم النموذج المستعمل مكتوب أسفل الجواب. في العروض المجانية، يمكن للمزود (مثل Google) استعمال هذا المحتوى لتحسين خدماته.',
      'يمر الإملاء الصوتي عبر خدمة الصوت في متصفحك (Google أو Microsoft)، أو عبر Google إذا لم تتوفر هذه الخدمة في متصفحك.',
      'ترسل القراءة بصوت مسموع نص الجواب من خادمنا إلى Google أو Microsoft، أو تستعمل صوت متصفحك. لا نحتفظ بالنص المقروء ولا بالصوت.',
      'تُخفى أرقام البطاقة الوطنية وسلاسل الأرقام الطويلة المكتوبة في السؤال قبل الإرسال. قد يخطئ هذا المرشح، وهو لا يشمل الصوت.',
    ],
  },
  { title: 'الحذف', text: ['من «حسابي»، يمكنك مسح معلوماتك أو سجل محادثاتك أو حسابك كاملًا. يسري الحذف في التطبيق فورًا.'] },
];

@Component({
  selector: 'app-privacy',
  imports: [Footer, RouterLink, Topbar],
  template: `
    <app-topbar />
    <main class="page prose">
      <h1>{{ i18n.t('privacy') }}</h1>
      <p><strong>{{ warning() }}</strong></p>
      @for (part of parts(); track $index) {
        <h2>{{ part.title }}</h2>
        @for (text of part.text; track $index) { <p>{{ text }}</p> }
        @if (part.list) {
          <ul>@for (item of part.list; track $index) { <li>{{ item }}</li> }</ul>
        }
      }
      <p><a routerLink="/connexion">{{ i18n.t('myAccount') }}</a></p>
    </main>
    <app-footer />
  `,
})
export class Privacy {
  protected readonly i18n = inject(I18n);
  protected readonly parts = computed(() => this.i18n.pick(FR, AR, EN, MSA));
  protected readonly warning = computed(() =>
    this.i18n.pick(
      'N’écrivez et ne dictez aucune information personnelle.',
      'ما تكتب ما تقول حتى معلومة شخصية.',
      'Don’t type or say any personal information.',
      'لا تكتب ولا تقل أي معلومة شخصية.',
    ),
  );
}
