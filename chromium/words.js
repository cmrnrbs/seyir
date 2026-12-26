// The few texts that only this version has. Everything else comes from the app's own catalogues.
import { language } from '../src/shared/i18n';

const WORDS = {
  tr: { tabs: 'Sekmeler', open: 'Açık sekmeler', close: 'Sekmeyi kapat: {name}', isolation: 'Bu sürümde sekmeler birbirinden tam yalıtılmış değildir. Parola ve ödeme bilgilerinizi telefonunuzda veya bilgisayarınızda girin.' },
  en: { tabs: 'Tabs', open: 'Open tabs', close: 'Close tab: {name}', isolation: 'In this version tabs are not fully isolated from each other. Enter passwords and payment details on your phone or computer.' },
  de: { tabs: 'Tabs', open: 'Offene Tabs', close: 'Tab schließen: {name}', isolation: 'In dieser Version sind Tabs nicht vollständig voneinander getrennt. Geben Sie Passwörter und Zahlungsdaten auf dem Telefon oder Computer ein.' },
  fr: { tabs: 'Onglets', open: 'Onglets ouverts', close: 'Fermer l’onglet : {name}', isolation: 'Dans cette version, les onglets ne sont pas entièrement isolés les uns des autres. Saisissez vos mots de passe et données de paiement sur votre téléphone ou votre ordinateur.' },
  es: { tabs: 'Pestañas', open: 'Pestañas abiertas', close: 'Cerrar pestaña: {name}', isolation: 'En esta versión las pestañas no están completamente aisladas entre sí. Introduzca contraseñas y datos de pago en el teléfono o el ordenador.' },
  ru: { tabs: 'Вкладки', open: 'Открытые вкладки', close: 'Закрыть вкладку: {name}', isolation: 'В этой версии вкладки не полностью изолированы друг от друга. Вводите пароли и платёжные данные на телефоне или компьютере.' },
};

/** In the privacy policy, among what is kept on the TV. */
export const ENGINE = {
  tr: 'Tarayıcı motorunun kendi tuttuğu gezilen sayfa listesi, Seyir her açıldığında silinir. Sayfaların hızlı açılması için saklanan parçaları (önbellek) kalır.',
  en: 'The browser engine’s own list of visited pages is erased each time Seyir starts. Parts of pages kept to open them faster (the cache) stay.',
  de: 'Die eigene Liste besuchter Seiten der Browser-Engine wird bei jedem Start von Seyir gelöscht. Seitenteile, die zum schnelleren Öffnen gespeichert sind (Cache), bleiben.',
  fr: 'La liste des pages visitées tenue par le moteur du navigateur est effacée à chaque démarrage de Seyir. Les éléments de pages gardés pour les ouvrir plus vite (le cache) restent.',
  es: 'La lista de páginas visitadas que lleva el propio motor del navegador se borra cada vez que se inicia Seyir. Las partes de páginas guardadas para abrirlas más rápido (la caché) permanecen.',
  ru: 'Собственный список посещённых страниц движка браузера стирается при каждом запуске Seyir. Части страниц, сохранённые для быстрого открытия (кэш), остаются.',
};

/** In the same place: the switch in the menu, which the browser keeps as a rule (requests.js). */
export const SWITCHED = {
  tr: 'Engellemeyi kapattığınız sitelerin adresleri, orada yeniden açana kadar TV’de saklanır. Geçmişi temizlemek bunları silmez.',
  en: 'The addresses of sites where you switched the blocking off stay on the TV until you switch it on again there. Clearing the history does not remove them.',
  de: 'Die Adressen der Seiten, auf denen Sie die Blockierung ausgeschaltet haben, bleiben auf dem TV, bis Sie sie dort wieder einschalten. Das Löschen des Verlaufs entfernt sie nicht.',
  fr: 'Les adresses des sites où vous avez désactivé le blocage restent sur le téléviseur jusqu’à ce que vous l’y réactiviez. Effacer l’historique ne les supprime pas.',
  es: 'Las direcciones de los sitios donde ha desactivado el bloqueo se guardan en el televisor hasta que lo vuelva a activar allí. Borrar el historial no las elimina.',
  ru: 'Адреса сайтов, на которых вы отключили блокировку, хранятся на телевизоре, пока вы не включите её там снова. Очистка истории их не удаляет.',
};

/** In the privacy policy, in place of what webOS's own engine shows to pages. */
export const SANDBOX = {
  tr: { title: 'Önemli: parolalar ve ödemeler', text: [
    'Bu tarayıcı TV’de Chromium’un güvenlik yalıtımı (sandbox) olmadan çalışır ve siteler aynı işlemi paylaşır. Tarayıcıdaki bir açığı kullanan kötü niyetli bir site, diğer sitelerdeki oturumlarınızı ve çerezlerinizi okuyabilir.',
    'Bu yüzden Seyir parola kaydetmez. Önemli hesaplarınıza burada giriş yapmayın, ödeme bilgisi yazmayın ve güvenmediğiniz siteleri açmayın.' ] },
  en: { title: 'Important: passwords and payments', text: [
    'On the TV this browser runs without Chromium’s sandbox, and sites share one process. A hostile site that uses a flaw in the browser could read your logins and cookies of other sites.',
    'Seyir therefore saves no passwords. Do not sign in to important accounts here, do not enter payment details, and do not open sites you do not trust.' ] },
  de: { title: 'Wichtig: Passwörter und Zahlungen', text: [
    'Auf dem TV läuft dieser Browser ohne die Sandbox von Chromium, und Seiten teilen sich einen Prozess. Eine bösartige Seite, die eine Lücke im Browser nutzt, könnte Ihre Anmeldungen und Cookies anderer Seiten lesen.',
    'Seyir speichert deshalb keine Passwörter. Melden Sie sich hier nicht bei wichtigen Konten an, geben Sie keine Zahlungsdaten ein und öffnen Sie keine Seiten, denen Sie nicht vertrauen.' ] },
  fr: { title: 'Important : mots de passe et paiements', text: [
    'Sur le téléviseur, ce navigateur fonctionne sans le bac à sable de Chromium et les sites partagent un même processus. Un site malveillant exploitant une faille du navigateur pourrait lire vos sessions et cookies d’autres sites.',
    'Seyir n’enregistre donc aucun mot de passe. Ne vous connectez pas ici à des comptes importants, ne saisissez pas de données de paiement et n’ouvrez pas de sites auxquels vous ne faites pas confiance.' ] },
  es: { title: 'Importante: contraseñas y pagos', text: [
    'En el televisor este navegador funciona sin el aislamiento (sandbox) de Chromium y los sitios comparten un mismo proceso. Un sitio malicioso que aproveche un fallo del navegador podría leer sus sesiones y cookies de otros sitios.',
    'Por eso Seyir no guarda contraseñas. No inicie sesión aquí en cuentas importantes, no introduzca datos de pago y no abra sitios en los que no confíe.' ] },
  ru: { title: 'Важно: пароли и платежи', text: [
    'На телевизоре этот браузер работает без песочницы Chromium, и сайты делят один процесс. Вредоносный сайт, использующий уязвимость браузера, мог бы прочитать ваши входы и файлы cookie других сайтов.',
    'Поэтому Seyir не сохраняет пароли. Не входите здесь в важные учётные записи, не вводите платёжные данные и не открывайте сайты, которым не доверяете.' ] },
};

export const word = (key, values = {}) => WORDS[language()][key].replace(/\{(\w+)\}/g, (_, name) => values[name]);
