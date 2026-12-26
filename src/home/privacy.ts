// The privacy policy as the app shows it (Settings > Privacy), which LG requires to be inside the app. It says
// what the policy says for the web app. The app with its own Chromium swaps some parts
// (chromium/build.mjs, chromium/words.js) and says what PRIVACY.md says: a change to one belongs in the other. Kept
// out of locales/, which are also part of the script that goes into every page.
import { CONTACT } from '../shared/about';
import type { Language } from '../shared/i18n';

/** When the text below last changed. */
export const PRIVACY_UPDATED = new Date(2026, 11, 21);

export interface PrivacyPart {
  title: string;
  text: string[];
}

type Parts = Record<'short' | 'stored' | 'network' | 'sites' | 'device' | 'blocking' | 'account' | 'contact', PrivacyPart>;

const TEXTS: Record<Language, Parts> = {
  tr: {
    short: {
      title: 'Kısaca',
      text: [
        'Seyir’in kendi sunucusu, reklamı, kullanım analizi ya da hata raporu yoktur ve hakkınızda veri satmaz. Aşağıda bu TV’de neyin saklandığı, internete neyin gittiği ve açtığınız sitelerin neyi görebildiği yazıyor.',
      ],
    },
    stored: {
      title: 'Bu TV’de saklananlar',
      text: [
        'Ana ekrandaki siteleriniz, ayarlarınız ve “Geçmişi kaydet” açıksa gezdiğiniz sayfalar (en çok 300). Siz silene kadar uygulamanın kendi depolama alanında kalır.',
        'Sitelerin çerezleri her tarayıcıdaki gibi saklanır; geçmişi temizlemek onları silmez.',
      ],
    },
    network: {
      title: 'İnternete gidenler',
      text: [
        'Açtığınız sayfalar o sitelerden istenir. Ana ekrandaki ve geçmişteki sitelerin simgeleri de sitenin kendisinden alınır; henüz açmadığınız ya da telefonda eklediğiniz bir site için de.',
        'Adres kutusuna yazdığınız aramalar Ayarlar’da seçtiğiniz arama motoruna gider ve onun gizlilik politikasına tabidir.',
      ],
    },
    sites: {
      title: 'Sitelerin görebildikleri',
      text: [
        'Her tarayıcıda olduğu gibi IP adresinizi ve tarayıcı kimliğini görürler; menü uyumlu olsun diye seçtiğiniz tema, renk ve dili de.',
        'Kötü niyetli bir sayfa, ana ekrana iletilen geçmiş kayıtlarını silebilir ya da sonradan açtığınız sayfaların adreslerini öğrenebilir.',
      ],
    },
    device: {
      title: 'Önemli: TV’nizin bilgileri',
      text: [
        'webOS, uygulamalara verdiği servis köprüsünü uygulamada açılan sayfalara da verir. Açtığınız bir site ya da içindeki bir reklam bu yolla TV modelini, yazılım sürümünü, ağ ve Wi-Fi bilgisini, TV ayarlarını ve cihazın benzersiz kimliğini okuyabilir.',
        'Seyir köprüyü sayfadan kaldırır ama bunu her durumda yapamaz. Güvenmediğiniz siteleri açmayın.',
      ],
    },
    blocking: {
      title: 'Engelleme',
      text: ['Reklam, açılır pencere ve çerez bandı engelleme, uygulamanın içindeki kurallarla TV’nizde yapılır. Neyin engellendiği hiçbir yere bildirilmez.'],
    },
    account: {
      title: 'Hesap (isteğe bağlı)',
      text: [
        'Giriş yaparsanız ayarlarınız, ana ekrandaki siteleriniz ve geçmişiniz Google Firebase’de saklanır. Bu kayıt şifrenizden üretilen anahtarla cihazınızda şifrelenir, şifre olmadan okunamaz. E-posta adresiniz Google’ın giriş hizmetinde tutulur.',
        'TV şifrenizi değil, bir oturum anahtarı ile şifreleme anahtarını saklar; TV’ye geliştirici erişimi olan biri bunları okuyabilir. Çıkış yapınca geçmiş bu TV’den silinir. Hesabı telefon uygulamasından silebilirsiniz.',
      ],
    },
    contact: { title: 'İletişim', text: ['Soru ya da güvenlik açığı bildirimi için: {contact}'] },
  },
  en: {
    short: {
      title: 'In short',
      text: ['Seyir has no server of its own, no advertising, no analytics and no crash reporting, and sells no data about you. Below is what is kept on this TV, what goes to the internet and what the sites you open can see.'],
    },
    stored: {
      title: 'Kept on this TV',
      text: [
        'The sites on your start screen, your settings and, if “Save history” is on, the pages you visited (300 at most). They stay in the app’s own storage until you clear them.',
        'Sites’ cookies are kept as in any browser; clearing the history does not remove them.',
      ],
    },
    network: {
      title: 'What goes to the internet',
      text: [
        'The pages you open are asked from their sites. The icons of the sites on your start screen and in your history come from each site itself, also for one you have not opened yet or added on your phone.',
        'Searches typed in the address box go to the search engine picked in Settings, under its own privacy policy.',
      ],
    },
    sites: {
      title: 'What sites can see',
      text: [
        'As in any browser they see your IP address and the browser’s identity, and also your theme, colour and language, so that the menu matches.',
        'A hostile page could erase the history records on their way to the start screen, or learn the addresses of pages you open after it.',
      ],
    },
    device: {
      title: 'Important: details of your TV',
      text: [
        'webOS gives the service bridge it gives apps to the pages opened in an app as well. A site, or an advert in it, can read the TV model, the software version, network and Wi-Fi details, TV settings and the device’s unique identifier this way.',
        'Seyir takes the bridge away from pages, but cannot do so in every case. Do not open sites you do not trust.',
      ],
    },
    blocking: {
      title: 'Blocking',
      text: ['Ads, pop-ups and cookie banners are blocked on your TV by rules built into the app. What is blocked is not reported anywhere.'],
    },
    account: {
      title: 'Account (optional)',
      text: [
        'If you sign in, your settings, start screen sites and history are stored in Google Firebase. The record is encrypted on your device with a key made from your password and cannot be read without it. Your email address is kept by Google’s sign-in service.',
        'The TV keeps a sign-in token and the encryption key, not your password; someone with developer access to the TV could read them. Signing out removes the history from this TV. You can delete the account in the phone app.',
      ],
    },
    contact: { title: 'Contact', text: ['For questions or to report a security problem: {contact}'] },
  },
  de: {
    short: {
      title: 'Kurz gesagt',
      text: ['Seyir hat keinen eigenen Server, keine Werbung, keine Nutzungsanalyse und keine Absturzberichte und verkauft keine Daten über Sie. Hier steht, was auf diesem TV gespeichert wird, was ins Internet geht und was geöffnete Seiten sehen können.'],
    },
    stored: {
      title: 'Auf diesem TV gespeichert',
      text: [
        'Die Seiten Ihres Startbildschirms, Ihre Einstellungen und, wenn „Verlauf speichern“ an ist, die besuchten Seiten (höchstens 300). Sie bleiben im Speicher der App, bis Sie sie löschen.',
        'Cookies der Seiten werden wie in jedem Browser gespeichert; das Löschen des Verlaufs entfernt sie nicht.',
      ],
    },
    network: {
      title: 'Was ins Internet geht',
      text: [
        'Geöffnete Seiten werden bei den jeweiligen Anbietern angefragt. Die Symbole der Seiten auf dem Startbildschirm und im Verlauf kommen von der Seite selbst, auch bei noch nicht geöffneten oder am Telefon hinzugefügten.',
        'Suchanfragen aus dem Adressfeld gehen an die in den Einstellungen gewählte Suchmaschine; dort gilt deren Datenschutzerklärung.',
      ],
    },
    sites: {
      title: 'Was Seiten sehen können',
      text: [
        'Wie in jedem Browser sehen sie Ihre IP-Adresse und die Browserkennung, außerdem Design, Farbe und Sprache, damit das Menü passt.',
        'Eine bösartige Seite könnte die Verlaufseinträge auf dem Weg zum Startbildschirm löschen oder die Adressen später geöffneter Seiten erfahren.',
      ],
    },
    device: {
      title: 'Wichtig: Daten Ihres TV',
      text: [
        'webOS gibt die Dienstbrücke der Apps auch an die in einer App geöffneten Seiten weiter. Eine Seite oder eine Werbung darin kann so das TV-Modell, die Softwareversion, Netzwerk- und WLAN-Daten, TV-Einstellungen und die eindeutige Gerätekennung lesen.',
        'Seyir entfernt die Brücke aus den Seiten, kann das aber nicht in jedem Fall. Öffnen Sie keine Seiten, denen Sie nicht vertrauen.',
      ],
    },
    blocking: {
      title: 'Blockieren',
      text: ['Werbung, Pop-ups und Cookie-Banner werden auf Ihrem TV durch Regeln in der App blockiert. Was blockiert wird, wird nirgendwohin gemeldet.'],
    },
    account: {
      title: 'Konto (freiwillig)',
      text: [
        'Wenn Sie sich anmelden, werden Einstellungen, Startbildschirm und Verlauf in Google Firebase gespeichert. Der Datensatz wird auf Ihrem Gerät mit einem aus Ihrem Passwort erzeugten Schlüssel verschlüsselt und ist ohne ihn nicht lesbar. Ihre E-Mail-Adresse liegt beim Anmeldedienst von Google.',
        'Der TV speichert nicht Ihr Passwort, sondern ein Anmelde-Token und den Schlüssel; wer Entwicklerzugriff auf den TV hat, könnte sie lesen. Beim Abmelden wird der Verlauf von diesem TV gelöscht. Das Konto löschen Sie in der Telefon-App.',
      ],
    },
    contact: { title: 'Kontakt', text: ['Fragen oder Sicherheitslücken melden: {contact}'] },
  },
  fr: {
    short: {
      title: 'En bref',
      text: ['Seyir n’a ni serveur propre, ni publicité, ni analyse d’usage, ni rapports d’erreur, et ne vend aucune donnée sur vous. Voici ce qui est gardé sur ce téléviseur, ce qui part sur internet et ce que les sites ouverts peuvent voir.'],
    },
    stored: {
      title: 'Gardé sur ce téléviseur',
      text: [
        'Les sites de votre écran d’accueil, vos réglages et, si « Enregistrer l’historique » est activé, les pages visitées (300 au plus). Ils restent dans le stockage de l’application jusqu’à ce que vous les effaciez.',
        'Les cookies des sites sont gardés comme dans tout navigateur ; effacer l’historique ne les supprime pas.',
      ],
    },
    network: {
      title: 'Ce qui part sur internet',
      text: [
        'Les pages ouvertes sont demandées à leurs sites. Les icônes des sites de l’écran d’accueil et de l’historique viennent du site lui-même, même pour un site pas encore ouvert ou ajouté sur votre téléphone.',
        'Les recherches tapées dans la barre d’adresse vont au moteur choisi dans les réglages, selon sa politique de confidentialité.',
      ],
    },
    sites: {
      title: 'Ce que les sites peuvent voir',
      text: [
        'Comme avec tout navigateur, ils voient votre adresse IP et l’identité du navigateur, ainsi que le thème, la couleur et la langue pour que le menu s’accorde.',
        'Une page malveillante pourrait effacer les entrées d’historique en route vers l’écran d’accueil, ou apprendre les adresses des pages ouvertes après elle.',
      ],
    },
    device: {
      title: 'Important : données du téléviseur',
      text: [
        'webOS donne aussi aux pages ouvertes dans une application le pont de services qu’il donne aux applications. Un site, ou une publicité qu’il contient, peut ainsi lire le modèle du téléviseur, la version du logiciel, les données réseau et Wi-Fi, les réglages et l’identifiant unique de l’appareil.',
        'Seyir retire ce pont des pages, mais n’y parvient pas dans tous les cas. N’ouvrez pas de sites auxquels vous ne faites pas confiance.',
      ],
    },
    blocking: {
      title: 'Blocage',
      text: ['Publicités, fenêtres surgissantes et bandeaux de cookies sont bloqués sur votre téléviseur par des règles intégrées. Ce qui est bloqué n’est signalé nulle part.'],
    },
    account: {
      title: 'Compte (facultatif)',
      text: [
        'Si vous vous connectez, vos réglages, les sites de l’écran d’accueil et l’historique sont stockés dans Google Firebase. L’enregistrement est chiffré sur votre appareil avec une clé tirée de votre mot de passe et illisible sans lui. Votre adresse e-mail est conservée par le service de connexion de Google.',
        'Le téléviseur garde un jeton de session et la clé de chiffrement, pas votre mot de passe ; une personne ayant l’accès développeur pourrait les lire. La déconnexion efface l’historique de ce téléviseur. Le compte se supprime dans l’application du téléphone.',
      ],
    },
    contact: { title: 'Contact', text: ['Questions ou signalement d’une faille de sécurité : {contact}'] },
  },
  es: {
    short: {
      title: 'En resumen',
      text: ['Seyir no tiene servidor propio, publicidad, análisis de uso ni informes de errores, y no vende datos sobre usted. Aquí se explica qué se guarda en este televisor, qué sale a internet y qué pueden ver los sitios que abre.'],
    },
    stored: {
      title: 'Guardado en este televisor',
      text: [
        'Los sitios de su pantalla de inicio, sus ajustes y, si «Guardar historial» está activado, las páginas visitadas (300 como máximo). Quedan en el almacenamiento de la aplicación hasta que los borre.',
        'Las cookies de los sitios se guardan como en cualquier navegador; borrar el historial no las elimina.',
      ],
    },
    network: {
      title: 'Qué sale a internet',
      text: [
        'Las páginas que abre se piden a sus sitios. Los iconos de los sitios de la pantalla de inicio y del historial vienen del propio sitio, también si aún no lo ha abierto o lo añadió en el teléfono.',
        'Las búsquedas escritas en la barra de direcciones van al buscador elegido en Ajustes, según su política de privacidad.',
      ],
    },
    sites: {
      title: 'Qué pueden ver los sitios',
      text: [
        'Como en cualquier navegador, ven su dirección IP y la identidad del navegador, además del tema, el color y el idioma para que el menú combine.',
        'Una página maliciosa podría borrar los registros del historial de camino a la pantalla de inicio, o conocer las direcciones de las páginas que abra después.',
      ],
    },
    device: {
      title: 'Importante: datos del televisor',
      text: [
        'webOS entrega el puente de servicios de las aplicaciones también a las páginas abiertas en ellas. Un sitio, o un anuncio dentro de él, puede leer así el modelo del televisor, la versión del software, datos de red y Wi-Fi, los ajustes y el identificador único del aparato.',
        'Seyir quita el puente de las páginas, pero no lo consigue en todos los casos. No abra sitios en los que no confíe.',
      ],
    },
    blocking: {
      title: 'Bloqueo',
      text: ['Los anuncios, ventanas emergentes y avisos de cookies se bloquean en su televisor con reglas incluidas en la aplicación. Lo bloqueado no se comunica a nadie.'],
    },
    account: {
      title: 'Cuenta (opcional)',
      text: [
        'Si inicia sesión, sus ajustes, los sitios de inicio y el historial se guardan en Google Firebase. El registro se cifra en su dispositivo con una clave creada a partir de su contraseña y no puede leerse sin ella. Su correo lo conserva el servicio de acceso de Google.',
        'El televisor guarda un token de sesión y la clave de cifrado, no su contraseña; alguien con acceso de desarrollador podría leerlos. Al cerrar sesión se borra el historial de este televisor. La cuenta se elimina en la aplicación del teléfono.',
      ],
    },
    contact: { title: 'Contacto', text: ['Preguntas o avisos sobre un fallo de seguridad: {contact}'] },
  },
  ru: {
    short: {
      title: 'Коротко',
      text: ['У Seyir нет своего сервера, рекламы, аналитики и отчётов о сбоях, и он не продаёт данные о вас. Ниже сказано, что хранится на этом телевизоре, что уходит в интернет и что видят открытые сайты.'],
    },
    stored: {
      title: 'Что хранится на телевизоре',
      text: [
        'Сайты главного экрана, настройки и, если включено «Сохранять историю», посещённые страницы (не более 300). Они остаются в хранилище приложения, пока вы их не удалите.',
        'Файлы cookie сайтов хранятся, как в любом браузере; очистка истории их не удаляет.',
      ],
    },
    network: {
      title: 'Что уходит в интернет',
      text: [
        'Открытые страницы запрашиваются у их сайтов. Значки сайтов главного экрана и истории берутся с самого сайта, в том числе если вы его ещё не открывали или добавили на телефоне.',
        'Поисковые запросы из адресной строки уходят в поисковую систему, выбранную в настройках, по её политике конфиденциальности.',
      ],
    },
    sites: {
      title: 'Что видят сайты',
      text: [
        'Как и в любом браузере, они видят ваш IP-адрес и идентификатор браузера, а также тему, цвет и язык, чтобы меню им соответствовало.',
        'Вредоносная страница может стереть записи истории по пути на главный экран или узнать адреса страниц, открытых после неё.',
      ],
    },
    device: {
      title: 'Важно: сведения о телевизоре',
      text: [
        'webOS передаёт мост служб, который получают приложения, и страницам, открытым в приложении. Сайт или реклама на нём могут так прочитать модель телевизора, версию ПО, сведения о сети и Wi-Fi, настройки и уникальный идентификатор устройства.',
        'Seyir убирает этот мост из страниц, но не всегда может это сделать. Не открывайте сайты, которым не доверяете.',
      ],
    },
    blocking: {
      title: 'Блокировка',
      text: ['Реклама, всплывающие окна и баннеры cookie блокируются на телевизоре правилами внутри приложения. Что именно заблокировано, никуда не сообщается.'],
    },
    account: {
      title: 'Учётная запись (по желанию)',
      text: [
        'Если вы вошли, настройки, сайты главного экрана и история хранятся в Google Firebase. Запись шифруется на вашем устройстве ключом из вашего пароля и без него не читается. Адрес эл. почты хранит служба входа Google.',
        'Телевизор хранит не пароль, а токен входа и ключ шифрования; их мог бы прочитать тот, у кого есть доступ разработчика. При выходе история удаляется с этого телевизора. Учётную запись можно удалить в приложении на телефоне.',
      ],
    },
    contact: { title: 'Связь', text: ['Вопросы и сообщения об уязвимостях: {contact}'] },
  },
};

/** The policy in a language: without the account part in a build that has none, and the contact one while there is no address. */
export function privacyParts(language: Language, { account, contact = CONTACT }: { account: boolean; contact?: string }): PrivacyPart[] {
  const parts = TEXTS[language];
  return [
    parts.short,
    parts.stored,
    parts.network,
    parts.sites,
    parts.device,
    parts.blocking,
    ...(account ? [parts.account] : []),
    ...(contact ? [{ title: parts.contact.title, text: parts.contact.text.map((line) => line.replace('{contact}', contact)) }] : []),
  ];
}
