import { EnterIcon, ExitIcon, PersonIcon } from "@radix-ui/react-icons";
import { Button, Flex, Text } from "@radix-ui/themes";
import React from "react";
import { useAuth } from "../contexts/AuthContext";

const SiteAuth = () => {
  const { isAuthenticated, username, handleSignIn, handleSignOut } = useAuth();

  return (
    <Flex
      direction={"column"}
      gap={"2"}
      align={"end"}
      justify={"end"}
      className="shrink-0"
    >
      {isAuthenticated && (
        <Flex direction={"row"} gap={"2"} align={"center"}>
          <PersonIcon className="shrink-0 hidden sm:block" />
          <Text
            size={"1"}
            weight={"medium"}
            color="gray"
            className="max-w-[96px] sm:max-w-[180px] truncate"
          >
            {username}
          </Text>
          <Button
            onClick={handleSignOut}
            size={"1"}
            variant="soft"
            color="ruby"
            className="shrink-0"
          >
            <span className="hidden sm:inline">Log out</span>
            <ExitIcon />
          </Button>
        </Flex>
      )}
      {!isAuthenticated && (
        <Flex
          gap={"2"}
          direction="row"
          justify={"end"}
          align={"center"}
        >
          <Button onClick={handleSignIn} size={"1"} variant="soft" color="blue" className="shrink-0">
            <Text size={"1"} weight={"medium"} className="sm:hidden">
              Sign in
            </Text>
            <Text size={"1"} weight={"medium"} className="hidden sm:inline">
              ArcGIS Online login
            </Text>
            <EnterIcon />
          </Button>
        </Flex>
      )}
    </Flex>
  );
};

export default SiteAuth;
