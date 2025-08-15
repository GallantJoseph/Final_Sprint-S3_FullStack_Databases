const express = require("express");
const expressWs = require("express-ws");
const path = require("path");
const mongoose = require("mongoose");
const session = require("express-session");
const bcrypt = require("bcrypt");

const PORT = 3000;
//TODO: Replace with the URI pointing to your own MongoDB setup
const MONGO_URI = "mongodb://0.0.0.0:27017/realtime_chat";
const app = express();
expressWs(app);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, "public")));
app.set("views", path.join(__dirname, "views"));
app.set("view engine", "ejs");
app.use(
	session({
		secret: "chat-app-secret",
		resave: false,
		saveUninitialized: true,
	})
);

const USER_ROLE = {
	user: "user",
	administrator: "admin",
};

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
  systemMessage: "systemMessage",
};

// Create the User Schema and the Model
const userSchema = new mongoose.Schema({
	username: { type: String, required: true, unique: true },
	password: { type: String, required: true },
	dateJoined: { type: Date, required: true },
	role: { type: String, required: true },
	banned: { type: Boolean, required: true },
});

const UserModel = mongoose.model("user", userSchema);

// Create the Chat Log Schema and the Model
const chatLogSchema = new mongoose.Schema({
	username: { type: String, required: true },
	message: { type: String, required: true },
	timeStamp: { type: Date, required: true },
});

const ChatLogModel = mongoose.model("chat_log", chatLogSchema);

let connectedClients = [];

//Note: These are (probably) not all the required routes, nor are the ones present all completed.
//But they are a decent starting point for the routes you'll probably need

app.ws("/ws", async (socket, request) => {
  const sessionUser = request.session.user;

  // Always fetch the latest user info from the database to check if they're banned
  let user = null;
  if (sessionUser && sessionUser.username) {
    user = await UserModel.findOne({ username: sessionUser.username }).lean();
  }

  socket.username = sessionUser?.username;

  // If banned, send a ban message and stop further actions
  if (user && user.banned) {
    await socket.send(
      JSON.stringify({
        messageType: MESSAGE_TYPE.banned,
        message: "You are banned and cannot send messages.",
      }));

      socket.close();
      return;
  }

  // If the user is already in the socket, don't create a new one.
  if (connectedClients.find((currentClient) => currentClient.username === sessionUser.username)){
    await socket.send(
      JSON.stringify({
        messageType: MESSAGE_TYPE.banned,
        message: "You can't open the chat in more than one window.",
      }));

      socket.close();
      return;
  }

  // If the user is not banned or don't have multiple windows open, add the socket to the list
  connectedClients.push(socket);

  // Load all the messages when a socket is open and a user is logged in
  if (user) {
    const loggedDateTime = request.session.loggedDateTime;

    // Get all the messages after the date and time that the user logged in
    const messages = await ChatLogModel.find({
      timeStamp: { $gt: loggedDateTime },
    });

    socket.send(
      JSON.stringify({ messageType: MESSAGE_TYPE.allMessages, messages })
    );

    // Get a list of all the connected users using the sockets array
    let connectedUsernames = [];

    connectedClients.forEach((client) => {
      if (client.username !== user.username) {
        connectedUsernames.push(client.username);
      }
    });

    // Send the list of all connected users to be picked up by the front end.
    socket.send(
      JSON.stringify({
        messageType: MESSAGE_TYPE.allConnectedUsers,
        connectedUsernames,
      })
    );
  }

  console.log(
    `Client connected via websocket, current socket count is: ` +
      connectedClients.length
  );

  socket.on("message", async (rawMessage) => {
    const parsedMessage = JSON.parse(rawMessage);
    const username = request.session.user.username;

    switch (parsedMessage.messageType) {
      case MESSAGE_TYPE.messageSent:
        try {
          const message = parsedMessage.message;
          const timeStamp = parsedMessage.timeStamp;

          await ChatLogModel.create({ username, message, timeStamp });

          // Once the message has been saved to the database, we then send it to the connected users
          connectedClients.forEach((client) => {
            client.send(
              JSON.stringify({
                username,
                message: message,
                timeStamp: timeStamp,
                messageType: MESSAGE_TYPE.messageReceived,
              })
            );
          });
        } catch (error) {
          console.log(`Something went wrong while saving/sending message to user: ${error}`);
        }
        break;

      case MESSAGE_TYPE.joinedChat:
        connectedClients.forEach((client) => {
          client.send(
            JSON.stringify({ username, messageType: MESSAGE_TYPE.userJoined })
          );
        });
        break;

      default:
        break;
    }
  });

  socket.on("close", () => {
    const socketIndex = connectedClients.indexOf(socket);

    if (socketIndex !== -1) {
      connectedClients.splice(socketIndex, 1);
    }

    // Tell all remaining clients they left
    connectedClients.forEach((client) => {
      if (client !== socket) {
        client.send(
          JSON.stringify({
            username: socket.username,
            messageType: MESSAGE_TYPE.userLeft,
          })
        );
      }
    });
  });
});

app.get("/", async (request, response) => {
	const user = request.session.user;
	let errorMessage = request.session.errorMessage;

	request.session.errorMessage = null;

	// If not logged in, redirect to the unauthenticated page
	// Otherwise, redirect them to their dashboard
	if (!user) {
		return response.render("index/unauthenticated", {
			user,
			errorMessage,
			showNavigation: true,
			onlineUsers: connectedClients.length,
		});
	} else {
		return response.render("index/authenticated", {
			user,
			errorMessage,
			showNavigation: true,
		});
	}
});

app.get("/login", (request, response) => {
	const user = request.session.user;
	let errorMessage = request.session.errorMessage;
  let successMessage = request.session.successMessage;

	// If a user is already logged in, redirect to root page
	if (user) {
		request.session.errorMessage = "You are currently logged in. Please log out first to log in to a different account.";
		return response.redirect("/");
	}

	request.session.errorMessage = null;
  request.session.successMessage = null;
	response.render("login", { user, errorMessage, successMessage });
});

app.post("/login", async (request, response) => {
	const { username, password } = request.body;

	// Try to log in
	try {
		let userFound = await UserModel.findOne({ username });
		userFound = userFound.toObject();

		if (userFound && bcrypt.compareSync(password, userFound.password)) {
			// Keep track of when they logged in
			request.session.loggedDateTime = Date.now();

			// Don't store the password in the session
			request.session.user = { ...userFound, password: null };

			return response.redirect("/");
		}
	} catch (error) {
		console.log(`Error while logging in: ${error}`);
		request.session.errorMessage = "An error has occured while attempting to log in. Please try again";
	}

	request.session.errorMessage = "Invalid credentials. Please try again.";
	return response.redirect("/login");
});

app.get("/signup", (request, response) => {
	const user = request.session.user;
	let errorMessage = request.session.errorMessage;

	// If the user is logged in, redirect them to the home page and display a message.
	// Otherwise, allow them to sign up.
	if (user) {
		request.session.errorMessage = "You are currently logged in. Please log out first to sign up for a new account.";
		return response.redirect("/");
	}

	request.session.errorMessage = null;
	response.render("signup", { user, errorMessage });
});

app.post("/signup", async (request, response) => {
	const { username, password } = request.body;

	// Check if the username is already taken
	if (await UserModel.findOne({ username }, {})) {
		request.session.errorMessage = "Username already taken. Please choose a different one.";
		return response.redirect("/signup");
	}

	// Hash the password and get the current date and time for the date joined
	const passwordHash = await bcrypt.hash(password, 10);
	const dateJoined = Date.now();

	// Register the user
	try {
		UserModel.create({
			username,
			password: passwordHash,
			dateJoined,
			role: USER_ROLE.user,
			banned: false,
		});

    request.session.successMessage = "New account created successfully.";

		return response.redirect("/login");
	} catch (error) {
		console.log(`Error while creating the account: ${error}`);
		request.session.errorMessage = "Error while creating the account. Please, try again.";

		return response.redirect("/signup");
	}
});

app.get("/dashboard", async (request, response) => {
	// The '/' route redirects the user to the dashboard if they are logged in
	// or allows them to sign up or log in if they are not
	response.redirect("/");
});

app.get("/profile", async (request, response) => {
	const user = request.session.user;
	const errorMessage = request.session.errorMessage;

	request.session.errorMessage = null;

	// If no user is logged in, redirect to home page
	if (!user) {
		return response.redirect("/");
	}

	try {
		let userFound = await UserModel.findOne({ username: user.username });
		if (!userFound) {
			request.session.errorMessage = "No user found with that username.";
			return response.redirect("/");
		}

		userFound = userFound.toObject();
		userFound.password = null;

		// Update the current user from the database
		request.session.user = userFound;

		request.session.errorMessage = null;
		return response.render("index/profile", {
			user: userFound,
			errorMessage,
			showNavigation: true,
		});
	} catch (error) {
		console.log(`Error while retrieving the user: ${error}`);
		request.session.errorMessage = "Error while retrieving the user.";
		return response.redirect("/");
	}
});

// Get someone else's profile (or own profile in new window)
app.get("/profile/:username", async (request, response) => {
  const username = request.params.username;
  const user = request.session.user; // logged-in user
  const errorMessage = request.session.errorMessage;

  if (!user) {
    request.session.errorMessage = "You must be logged in to access the profile page."
    return response.redirect("/");
  }

  try {
    let userFound = await UserModel.findOne({ username });
    if (!userFound) {
      request.session.errorMessage = "No user found with that username.";
      return response.redirect("/");
    }

    userFound = userFound.toObject();
    userFound.password = null;

    // Always hide navigation for this route
    const showNavigation = false;

    request.session.errorMessage = null;
    return response.render("index/profile", {
      user: userFound,
      errorMessage,
      showNavigation,
    });
  } catch (error) {
    console.log(`Error while retrieving the user: ${error}`);
    request.session.errorMessage = "Error while retrieving the user.";
    return response.redirect("/");
  }
});

app.post("/logout", async (request, response) => {
  // Get the socket that they're on and close it before we destroy the session.
  try {
      const socket = await connectedClients.find((client) => client.username === request.session.user.username);

      if (socket) {
        await socket.close();
      }
  } catch (error) {
    request.session.errorMessage = "Error while logging out.";
    console.log(`Error while logging out: ${error}`);
  }

  // Make sure the socket is closed and redirect the user to the home page
  setTimeout(() => {
    	request.session.destroy((error) => {
		response.redirect("/");
	});
  }, 500);

});

app.get("/admin", async (request, response) => {
  const user = request.session.user;
  const errorMessage = request.session.errorMessage;

  // If no user is logged in, redirect to home page
  if (!user) {
    request.session.errorMessage = "You must be logged in as an administrator to access the Admin Dashboard."
    return response.redirect("/");
  }

  const isAdmin = user.role === "admin";

  if (!isAdmin) {
    request.session.errorMessage =
      "You do not have access to the Admin Dashboard, as you are not an admin.";
    return response.redirect("/");
  }

  try {
    const allUsers = await UserModel.find({}, { password: 0, __v: 0 });

    // Reset the error message and render the Admin Dashboard page
    request.session.errorMessage = null;
    return response.render("index/admin", {
      user,
      errorMessage,
      allUsers,
      showNavigation: true,
    });
  } catch (error) {
    console.log(`Error while retrieving the list of users: ${error}`);
    request.session.errorMessage = "Error while retrieving the list of users.";
  }

  return response.redirect("/");
});

app.post("/admin/ban-user", async (req, res) => {
  const user = req.session.user;

  // Only admins can ban users
  if (!user || user.role !== "admin") {
    req.session.errorMessage = "You do not have permission to ban users.";
    return res.redirect("/");
  }

  const userId = req.body.id;

  // Check if we got a user id
  if (!userId) {
    req.session.errorMessage = "No user selected to ban.";
    return res.redirect("/admin");
  }

  try {
    // Find the user we want to ban
    const userToBan = await UserModel.findById(userId);

    // Prevent banning other admins
    if (userToBan.role === "admin") {
      req.session.errorMessage = "You cannot ban an admin.";
      return res.redirect("/admin");
    }

    // Ban the user in the database
    await UserModel.findByIdAndUpdate(userId, { banned: true });

    // If they are currently connected via WebSocket, kick them out
    const bannedUserSocket = connectedClients.find(
      (curClient) => curClient.username === userToBan.username
    );

    if (bannedUserSocket) {
      await bannedUserSocket.send(
        JSON.stringify({
          messageType: MESSAGE_TYPE.banned,
          message: "You are banned and cannot send messages.",
        })
      );

      bannedUserSocket.close(); // <-- boot them immediately
    }

    res.redirect("/admin");
  } catch (err) {
    console.error(err);
    req.session.errorMessage = "Could not ban the user. Try again.";
    res.redirect("/admin");
  }
});

app.post("/admin/unban-user", async (req, res) => {
  const user = req.session.user;

  // Check if user is admin
  if (!user || user.role !== "admin") {
    req.session.errorMessage =
      "You do not have the permissions to un-ban Users.";
    res.redirect("/");
    return;
  }

  const userId = req.body.id;

  // Check if we got a user id
  if (!userId) {
    req.session.errorMessage = "No user selected to un-ban.";
    res.redirect("/admin");
    return;
  }

  // Try to unban the user
  try {
    const userToUnban = await UserModel.findByIdAndUpdate(userId, {
      banned: false,
    });

    res.redirect("/admin");
  } catch (error) {
    req.session.errorMessage = "Could not unban the user. Try again.";
    console.log(`Could not unban the user: ${error}`);
    res.redirect("/admin");
  }
});

mongoose
	.connect(MONGO_URI)
	.then(() => app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`)))
	.catch((err) => console.error("MongoDB connection error:", err));
