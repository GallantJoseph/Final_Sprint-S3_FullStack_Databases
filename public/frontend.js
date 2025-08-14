const chatForm = document.querySelector("#chat-form");
const chatHistory = document.querySelector("#chat-history");
const messageInput = document.querySelector("#message-textbox");
const connectedUsersList =  document.querySelector('#connected-users-list');

// const webSocket = new WebSocket("ws://localhost:3000/ws");
const protocol = window.location.protocol === "https:" ? "wss" : "ws";
const webSocketUrl = `${protocol}://${window.location.host}/ws`;
const webSocket = new WebSocket(webSocketUrl);

const MESSAGE_TYPE = {
  allMessages: "allMessages",
  allConnectedUsers: "allConnectedUsers",
  messageSent: "messageSent",
  messageReceived: "messageReceived",
  joinedChat: "joinedChat",
  leftChat: "leftChat",
  userJoined: "userJoined",
  userLeft: "userLeft",
  banned: "banned",
  unbanned: "unbanned",
};

webSocket.addEventListener("message", (event) => {
  const eventData = JSON.parse(event.data);

  switch (eventData.messageType) {
    case MESSAGE_TYPE.allMessages:
        eventData.messages.forEach((currentElement) => {
        onNewMessageReceived(
            currentElement.username,
            currentElement.timeStamp,
            currentElement.message
        );
        });

        // Send a message to the back end that the user has joined the chat, to the other users
        webSocket.send(JSON.stringify({ messageType: MESSAGE_TYPE.joinedChat }));
        break;
    case MESSAGE_TYPE.allConnectedUsers:
        if (eventData.connectedUsernames) {
            eventData.connectedUsernames.forEach((username) => {
                addConnectedUser(username);
            });
        };
        break;
    case MESSAGE_TYPE.messageReceived:
      onNewMessageReceived(
        eventData.username,
        eventData.timeStamp,
        eventData.message
      );
      break;

    case MESSAGE_TYPE.userJoined:
      if (eventData.username) {
        onUserConnected(eventData.username);
        console.log(`eventData.username: ${eventData.username}`);
      }
      break;

    case MESSAGE_TYPE.userLeft:
      onUserDisconnected(eventData.username);
      break;

    // handle banned users
    case MESSAGE_TYPE.banned:
      messageInput.disabled = true;
      chatForm.querySelector("button").disabled = true;

      // Show the ban message in chat
      const element = document.createElement("span");
      element.innerHTML = `<p class="system-message">${eventData.message}</p>`;
      chatHistory.appendChild(element);
      chatHistory.scrollTop = chatHistory.scrollHeight;
      break;

    case MESSAGE_TYPE.unbanned:
      messageInput.disabled = false;
      chatForm.querySelector("button").disabled = false;

      // Show the your free message in chat
      element = document.createElement("span");
      element.innerHTML = `<p class="system-message">${eventData.message}</p>`;
      chatHistory.appendChild(element);
      break;
  }

  console.log(eventData);
});

chatForm.addEventListener("submit", (event) => {
  onMessageSent(event);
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
  const element = document.createElement("span");

  const formattedDateTime = formatDateTime(new Date());

  element.innerHTML = `<p class="system-message">${formattedDateTime} - <span class="username">${username}</span> has joined the chat.</p>`;

  chatHistory.appendChild(element);

  // When a user connects, add them to the list of connected users
  addConnectedUser(username);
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
    const element = document.createElement("span");

    const formattedDateTime = formatDateTime(new Date());

    element.innerHTML = `<p class = "system-message">${formattedDateTime} - <span class="username">${username}</span> has left the chat.</p>`;

    chatHistory.appendChild(element);

    // When a user disconnects, remove them to the list of connected users
    removeConnectedUser(username);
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
function onNewMessageReceived(username, timeStamp, message) {
  const element = document.createElement("span");

  const formattedDateTime = formatDateTime(new Date(timeStamp));

  element.innerHTML = `<p  class="chat-message">${formattedDateTime} - <span class="username">${username}:</span> ${message} </p>`;

  chatHistory.appendChild(element);
  // Scroll to bottom so newest message is visible
  chatHistory.scrollTop = chatHistory.scrollHeight;
}

/**
 * Handles sending a message to the server when the user sends a new message
 * @param {FormDataEvent} event The form submission event containing the message information
 */
function onMessageSent(event) {
  event.preventDefault();

  const messageValue = messageInput.value.trim();
  messageInput.value = "";

  webSocket.send(
    JSON.stringify({
      message: messageValue,
      timeStamp: Date.now(),
      messageType: MESSAGE_TYPE.messageSent,
    })
  );
}

function addConnectedUser(username) {
    
    const element = document.createElement("li");

    element.innerHTML = `<a href='profile/${username}'>${username}</a>`;

    connectedUsersList.appendChild(element);
}

function removeConnectedUser(username) {
    connectedUsersList.childNodes.forEach((usernameLi) => {
        const firstChild = usernameLi.firstChild;

        if (firstChild) {
            if (usernameLi.firstChild.innerText === username) {
                connectedUsersList.removeChild(usernameLi);
                return true;
            }
        }
    });
}

function formatDateTime(date) {
  let hours = date.getHours();
  const ampm = hours >= 12 ? "PM" : "AM";
  hours = hours % 12;
  if (hours === 0) hours = 12; // midnight or noon

  const minutes = String(date.getMinutes()).padStart(2, "0");

  return `${hours}:${minutes} ${ampm}`;
}
