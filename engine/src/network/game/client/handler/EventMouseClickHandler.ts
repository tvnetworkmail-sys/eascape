import Player from '#/engine/entity/Player.js';
import ClientGameMessageHandler from '#/network/game/client/ClientGameMessageHandler.js';
import EventMouseClick from '#/network/game/client/model/EventMouseClick.js';

export default class EventMouseClickHandler extends ClientGameMessageHandler<EventMouseClick> {
    handle(message: EventMouseClick, player: Player): boolean {
        player.input.mouseClick(message);
        // EASCape: in-game bot detection, and input presence and quality
        player.botWatch.click(message.info, player.inputPresence.click(message.info));
        return true;
    }
}
