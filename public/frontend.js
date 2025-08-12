const chatForm = document.querySelector("#chat-form");
const chatHistory = document.querySelector("#chat-history");
const messageInput = document.querySelector("#message-textbox");

const webSocket = new WebSocket("ws://localhost:3000/ws");

const MESSAGE_TYPE = {
    allMessages: "allMessages",
    messageSent: "messageSent",
    messageReceived: "messageReceived",
    userJoined: "userJoined",
    userLeft: "userLeft"
}

webSocket.addEventListener("message", (event) => {
    const eventData = JSON.parse(event.data);

    switch(eventData.messageType) {
        case MESSAGE_TYPE.allMessages:
            eventData.messages.forEach(currentElement => {
                const element = document.createElement("span");
                element.innerHTML = `<p>${currentElement.timeStamp} - ${currentElement.username}: ${currentElement.message} </p>`;

                chatHistory.appendChild(element);
            });
    }

    console.log(eventData);
});

chatForm.addEventListener("submit", (event) => {
  event.preventDefault();

  const messageValue = messageInput.value.trim();

  const element = document.createElement("span");
  element.innerText = messageValue;

  chatHistory.appendChild(element);
  messageInput.value = "";

  webSocket.send(JSON.stringify({message: messageValue, timeStamp: Date.now(), messageType: MESSAGE_TYPE.messageSent}));
});

/**
 * Handles updating the chat user list when a new user connects
 * 
 * This function isn't necessary and should be deleted if unused. But it's left as a hint to how you might want 
 * to handle users connecting
 * 
 * @param {string} username The username of the user who joined the chat
 */
function onUserConnected(username) {

}

/**
 * Handles updating the chat list when a user disconnects from the chat
 * 
 * This function isn't necessary and should be deleted if unused. But it's left as a hint to how you might want 
 * to handle users disconnecting
 * 
 * @param {string} username The username of the user who left the chat
 */
function onUserDisconnected(username) {

}

/**
 * Handles updating the chat when a new message is received
 * 
 * This function isn't necessary and should be deleted if unused. But it's left as a hint to how you might want 
 * to handle new messages arriving
 * 
 * @param {string} username The username of the user who sent the message
 * @param {string} timestamp When the message was sent
 * @param {string} message The message that was sent
 */
function onNewMessageReceived(username, timestamp, message) {

}

/**
 * Handles sending a message to the server when the user sends a new message
 * @param {FormDataEvent} event The form submission event containing the message information
 */
function onMessageSent(event) {
    //Note: This code might not work, but it's left as a bit of a hint as to what you might want to do when handling 
    //      new messages. It assumes that user's are sending messages using a <form> with a <button> clicked to
    //      do the submissions. 
    event.preventDefault();
    const formData = new FormData(event.target, event.submitter);
    const inputs = event.target.querySelectorAll("input");
}

//Note: This code might not work, but it's left as a bit of a hint as to what you might want to do trying to setup 
//      adding new messages
//document.getElementById("message-form").addEventListener("submit", onMessageSent);