/**
 * Short ready-made messages for what the driver is doing right now, in the driver's language. `stage` is the booking's status; 'In Transit' is the drive to the
 * pickup, 'Trip Ongoing' the passenger on board.
 */
export function driverMessageTemplates(stage: string, tl: boolean): string[] {
  if (stage === 'Accepted' || stage === 'In Transit' || stage === 'Driver Assigned') {
    return tl
      ? ['Papunta na po ako sa pickup.', 'Darating po ako sa loob ng 3 minuto.', 'Matrapik po. Baka medyo matagalan ako.',
         'May saradong daan po. Iikot po ako, pakihintay.', 'Pakihintay po sa pickup spot.']
      : ["I'm on my way to the pickup.", "I'll arrive in about 3 minutes.", "There's heavy traffic. I may take a little longer.",
         "A road is closed. I'm taking another way, please wait.", 'Please wait at the pickup spot.'];
  }
  if (stage === 'Arrived at Pickup' || stage === 'Driver Arrived') {
    // Rules 11.1 - 11.3: the first name is checked before boarding, and a booking of another account is not accepted unless its passenger is there
    return tl
      ? ['Nandito na po ako sa pickup.', 'Naghihintay po ako sa labas.', 'Maaari na po kayong lumabas.',
         'Maaari po bang sabihin ang inyong unang pangalan? Kailangan ko po itong itugma sa booking.',
         'Ibang account po ang may-ari ng booking na ito. Ang nakarehistrong pasahero lamang po ang maisasakay ko.']
      : ["I'm at the pickup.", "I'm waiting outside.", 'You can come out now.',
         'May I have your first name, please? I need to check it against the booking.',
         'This booking belongs to another account. I can only take the registered passenger, please.'];
  }
  if (stage === 'Trip Ongoing') {
    // Rule 11.4: a wrong passenger found after the trip started: stop safely and confirm with them through the app
    return tl
      ? ['Papunta na po tayo sa destinasyon.', 'Paki-ingatan po ang inyong mga gamit.', 'May trapiko po, dahan-dahan tayo.',
         'May saradong daan po sa unahan. Dadaan tayo sa ibang ruta.',
         'Ikaw po ba ang nakarehistrong pasahero sa booking na ito? Titigil po ako sa ligtas na lugar para makumpirma.']
      : ["We're on our way to your destination.", 'Please keep your belongings with you.', "There's some traffic, we'll go carefully.",
         "A road ahead is closed. We'll take another way.",
         'Are you the passenger registered for this booking? I will stop somewhere safe so we can confirm.'];
  }
  return tl
    ? ['Malapit na po tayo sa destinasyon.', 'Pakihanda po ang pamasahe. Salamat!', 'Pababa na po tayo.']
    : ["We're almost at your destination.", 'Please prepare your fare. Thank you!', "I'll drop you off here."];
}
